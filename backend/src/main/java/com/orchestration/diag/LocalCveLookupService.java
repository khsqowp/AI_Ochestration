package com.orchestration.diag;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
class LocalCveLookupService {
  private static final int MAX_ITEMS = 60;
  static final int MAX_LENGTH = 200;
  private static final int MAX_CVES = 200;
  private static final int MAX_CRITERIA_ROWS = 20_000;
  private static final Pattern VERSION = Pattern.compile("^[0-9][0-9a-zA-Z._-]*$");
  private static final String SAAS_NOTE = "Wappalyzer 분류 기준 SaaS/추적 스크립트로 분류된 제품입니다 — 설치형 소프트웨어가 아니라 CPE/CVE 조회 대상이 아닐 가능성이 높습니다(실제 취약점이 없다는 보장은 아님).";
  private static final String SAAS_NOTE_WITH_RESULTS = "Wappalyzer 분류 기준 SaaS/추적 스크립트 제품입니다 — 아래 결과는 동명의 다른 소프트웨어(플러그인 등)와 CPE 이름이 겹쳐 나온 오탐일 수 있습니다. 설치형 여부를 확인하세요.";
  private static final String WORDPRESS_ONLY_NOTE = "이 제품명은 로컬 CPE 사전에 WordPress 플러그인으로만 등록돼 있습니다 — 조회 대상이 WordPress 플러그인이 아니라면 동명의 다른 소프트웨어와 겹친 오탐일 수 있습니다.";
  private static final Set<String> SAAS_NAMES = loadSaasNames();

  private static Set<String> loadSaasNames() {
    try (var stream = LocalCveLookupService.class.getResourceAsStream("/wappalyzer-saas.json")) {
      if (stream == null) return Set.of();
      List<String> names = new ObjectMapper().readValue(stream, new TypeReference<List<String>>() {});
      Set<String> tightNames = new java.util.HashSet<>();
      for (String name : names) tightNames.add(tight(name));
      return Set.copyOf(tightNames);
    } catch (IOException exception) {
      return Set.of();
    }
  }
  private final Path database;
  private final LocalCveDismissalService dismissals;
  private Map<String, List<Candidate>> index = Map.of();
  private String indexError;

  LocalCveLookupService(@Value("${app.local-cve-db.path:/Users/user/CODE/cve-intel-raw/links.db}") String path,
      LocalCveDismissalService dismissals) {
    this.database = Path.of(path).toAbsolutePath();
    this.dismissals = dismissals;
  }

  @PostConstruct
  void buildIndex() {
    try (Connection connection = openReadOnly();
         PreparedStatement statement = connection.prepareStatement("SELECT DISTINCT cpe_name FROM cpe_dict");
         ResultSet rows = statement.executeQuery()) {
      Map<Pair, Integer> counts = new HashMap<>();
      Map<Pair, Integer> wordpressCounts = new HashMap<>();
      while (rows.next()) {
        String cpe = rows.getString(1);
        String[] parts = cpe == null ? new String[0] : cpe.split(":", -1);
        if (parts.length < 6 || parts[0].equals("cpe") == false || parts[1].equals("2.3") == false) continue;
        String vendor = parts[3], product = parts[4];
        if (vendor.isBlank() || product.isBlank() || vendor.equals("*") || product.equals("*")) continue;
        Pair pair = new Pair(vendor, product);
        counts.merge(pair, 1, Integer::sum);
        if (parts.length > 10 && parts[10].equals("wordpress")) wordpressCounts.merge(pair, 1, Integer::sum);
      }
      Map<String, List<Candidate>> built = new HashMap<>();
      counts.forEach((pair, count) -> {
        boolean wordpressOnly = wordpressCounts.getOrDefault(pair, 0) >= count;
        Candidate candidate = new Candidate(pair.vendor, pair.product, count, false, wordpressOnly);
        for (String key : List.of(norm(pair.product), tight(pair.product),
            norm(pair.vendor) + " " + norm(pair.product), tight(pair.vendor + pair.product))) {
          if (!key.isBlank()) built.computeIfAbsent(key, ignored -> new ArrayList<>()).add(candidate);
        }
      });
      try (PreparedStatement osvStatement = connection.prepareStatement(
          "SELECT package_name, COUNT(DISTINCT osv_id) FROM osv_affected WHERE ecosystem = 'npm' GROUP BY package_name");
           ResultSet osvRows = osvStatement.executeQuery()) {
        while (osvRows.next()) {
          String packageName = osvRows.getString(1);
          Candidate candidate = new Candidate("npm", packageName, osvRows.getInt(2), true, false);
          for (String key : List.of(norm(packageName), tight(packageName), tight(packageName) + "js")) {
            if (!key.isBlank()) built.computeIfAbsent(key, ignored -> new ArrayList<>()).add(candidate);
          }
        }
      } catch (SQLException exception) {
        if (!isMissingTable(exception, "osv_affected")) throw exception;
      }
      built.replaceAll((key, candidates) -> candidates.stream().distinct()
          .sorted(Comparator.comparingInt(Candidate::popularity).reversed()
              .thenComparing(Candidate::vendor).thenComparing(Candidate::product)).toList());
      index = Map.copyOf(built);
      indexError = null;
    } catch (Exception exception) {
      index = Map.of();
      indexError = "로컬 CVE 데이터베이스를 사용할 수 없습니다.";
    }
  }

  List<ItemResult> lookup(List<Query> queries) {
    if (queries == null) return List.of();
    List<ItemResult> results = new ArrayList<>(queries.stream().limit(MAX_ITEMS).map(this::lookup).toList());
    if (queries.size() > MAX_ITEMS) {
      results.add(new ItemResult("입력 개수 제한", "", false, List.of(),
          "입력한 " + queries.size() + "개 중 상위 " + MAX_ITEMS + "개만 조회했습니다 — 나머지 "
              + (queries.size() - MAX_ITEMS) + "개는 조회되지 않았습니다. 나눠서 다시 요청하세요.", null));
    }
    return List.copyOf(results);
  }

  private ItemResult lookup(Query query) {
    if (query == null || query.product() == null || query.product().isBlank()
        || query.version() == null || query.version().isBlank()) {
      return ItemResult.failure(query, "제품명과 버전을 입력해 주세요.");
    }
    if (query.product().length() > MAX_LENGTH || query.version().length() > MAX_LENGTH) {
      return ItemResult.failure(query, "제품명과 버전은 각각 200자 이하여야 합니다.");
    }
    if (indexError != null) return ItemResult.failure(query, indexError);

    List<Candidate> candidates = findCandidates(query.product());
    boolean isSaas = SAAS_NAMES.contains(tight(query.product()));
    if (candidates.isEmpty()) {
      return new ItemResult(query.product(), query.version(), false, List.of(), null, isSaas ? SAAS_NOTE : null);
    }
    try (Connection connection = openReadOnly()) {
      List<CandidateResult> results = new ArrayList<>();
      for (Candidate candidate : candidates) {
        List<CveMatch> cves = candidate.osv ? findOsvCves(connection, candidate, query.version()) : findCves(connection, candidate, query.version());
        results.add(new CandidateResult(candidate.vendor, candidate.product, candidate.popularity, cves,
            List.of(candidate.osv ? "OSV/npm" : "NVD/CPE")));
      }
      results = dedupeAcrossSources(candidates, results);
      MergeResult merged = mergeSameProduct(candidates, results);
      candidates = merged.candidates();
      results = new ArrayList<>(merged.results());
      Map<String, Integer> counts = dismissals.countsFor(norm(query.product()));
      results.sort(Comparator.comparingInt(candidate -> counts.getOrDefault(
          candidate.vendor() + "\u0000" + candidate.product(), 0)));
      List<String> noteParts = new ArrayList<>();
      if (isSaas) noteParts.add(SAAS_NOTE_WITH_RESULTS);
      if (candidates.stream().anyMatch(candidate -> !candidate.osv && candidate.wordpressOnly)) noteParts.add(WORDPRESS_ONLY_NOTE);
      String note = noteParts.isEmpty() ? null : String.join(" ", noteParts);
      return new ItemResult(query.product(), query.version(), candidates.size() > 1, results, null, note);
    } catch (Exception exception) {
      return ItemResult.failure(query, "로컬 CVE 조회에 실패했습니다.");
    }
  }

  // NVD/CPE 조회와 OSV/npm 조회는 같은 실제 취약점을 각자의 ID로 따로 들고 있는 경우가 많다 — 먼저 나온 쪽(CPE,
  // 설명/CVSS 포함)이 그 CVE ID를 선점하고, 뒤에 나온 OSV 쪽의 동일 CVE는 제거한다.
  private static List<CandidateResult> dedupeAcrossSources(List<Candidate> candidates, List<CandidateResult> results) {
    Set<String> seen = new java.util.HashSet<>();
    for (int i = 0; i < candidates.size(); i++) {
      if (candidates.get(i).osv) continue;
      for (CveMatch cve : results.get(i).cves()) seen.add(norm(cve.cveId()));
    }
    List<CandidateResult> deduped = new ArrayList<>(results.size());
    for (int i = 0; i < candidates.size(); i++) {
      CandidateResult result = results.get(i);
      if (!candidates.get(i).osv) { deduped.add(result); continue; }
      List<CveMatch> kept = new ArrayList<>();
      for (CveMatch cve : result.cves()) if (seen.add(norm(cve.cveId()))) kept.add(cve);
      deduped.add(new CandidateResult(result.vendor(), result.product(), result.popularity(), kept, result.sources()));
    }
    return deduped;
  }

  // 같은 실제 패키지를 가리키는 CPE 후보 1개 + OSV 후보 1개만 있을 때는(진짜 벤더 모호성이 아니라 출처가 둘로
  // 나뉜 것뿐이므로) 하나의 결과로 합쳐서 보여준다. 후보가 2개를 넘으면(예: nginx의 벤더 모호성) 그대로 둔다.
  private static MergeResult mergeSameProduct(List<Candidate> candidates, List<CandidateResult> results) {
    if (candidates.size() != 2 || candidates.get(0).osv == candidates.get(1).osv) {
      return new MergeResult(candidates, results);
    }
    int cpeIndex = candidates.get(0).osv ? 1 : 0;
    int osvIndex = 1 - cpeIndex;
    List<CveMatch> combined = new ArrayList<>(results.get(cpeIndex).cves());
    combined.addAll(results.get(osvIndex).cves());
    CandidateResult merged = new CandidateResult(candidates.get(cpeIndex).vendor, candidates.get(cpeIndex).product,
        candidates.get(cpeIndex).popularity, combined, List.of("NVD/CPE", "OSV/npm"));
    return new MergeResult(List.of(candidates.get(cpeIndex)), List.of(merged));
  }

  private List<Candidate> findCandidates(String input) {
    LinkedHashSet<Candidate> found = new LinkedHashSet<>();
    add(found, input);
    String trimmed = input.trim();
    int space = trimmed.lastIndexOf(' ');
    if (space > 0 && VERSION.matcher(trimmed.substring(space + 1)).matches()) add(found, trimmed.substring(0, space));
    if (space < 0) {
      var matcher = Pattern.compile("^(.*?)[\\s_-]*([0-9][0-9a-zA-Z.]*)$").matcher(trimmed);
      if (matcher.matches() && !matcher.group(1).isBlank()) add(found, matcher.group(1));
    }
    return found.stream().sorted(Comparator.comparingInt(Candidate::popularity).reversed()
        .thenComparing(Candidate::vendor).thenComparing(Candidate::product)).toList();
  }

  private void add(Set<Candidate> found, String value) {
    String spaced = norm(value), compact = tight(value);
    found.addAll(index.getOrDefault(spaced, List.of()));
    found.addAll(index.getOrDefault(compact, List.of()));
  }

  private List<CveMatch> findCves(Connection connection, Candidate candidate, String version) throws Exception {
    String prefix = "cpe:2.3:%:" + escapeLike(candidate.vendor) + ":" + escapeLike(candidate.product) + ":%";
    Map<String, CveMatch> matches = new LinkedHashMap<>();
    try {
      readCves(connection, "SELECT c.cve_id, c.criteria, c.vulnerable, c.version_start_including, c.version_start_excluding, c.version_end_including, c.version_end_excluding, d.description, d.cvss_score, d.cvss_vector, d.cvss_severity "
          + "FROM cve_cpe_criteria c LEFT JOIN cve_detail d ON d.cve_id = c.cve_id "
          + "WHERE c.criteria LIKE ? ESCAPE '!' AND c.vulnerable = 1 AND (d.description IS NULL OR d.description NOT LIKE 'Rejected reason:%') ORDER BY c.cve_id LIMIT " + MAX_CRITERIA_ROWS,
          prefix, version, matches, true);
    } catch (SQLException exception) {
      if (!isMissingTable(exception, "cve_detail")) throw exception;
      readCves(connection, "SELECT cve_id, criteria, vulnerable, version_start_including, version_start_excluding, version_end_including, version_end_excluding FROM cve_cpe_criteria WHERE criteria LIKE ? ESCAPE '!' AND vulnerable = 1 ORDER BY cve_id LIMIT " + MAX_CRITERIA_ROWS, prefix, version, matches, false);
    }
    if (matches.isEmpty()) return List.of();
    String placeholders = String.join(",", java.util.Collections.nCopies(matches.size(), "?"));
    String sql = "SELECT DISTINCT alias, source FROM links WHERE alias IN (" + placeholders + ") ORDER BY alias, source";
    Map<String, List<String>> references = new HashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(sql)) {
      int parameter = 1;
      for (String cveId : matches.keySet()) statement.setString(parameter++, cveId);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) references.computeIfAbsent(rows.getString(1), ignored -> new ArrayList<>()).add(rows.getString(2));
      }
    } catch (SQLException exception) {
      if (!isMissingTable(exception, "links")) throw exception;
    }
    Set<String> conflicts = findVersionConflicts(connection, candidate.product, version, matches.keySet());
    return matches.values().stream().map(cve -> new CveMatch(cve.cveId(), cve.criteria(), cve.versionBounded(), cve.rangeEvidence(),
        cve.description(), cve.cvssScore(), cve.cvssVector(), cve.cvssSeverity(), references.getOrDefault(cve.cveId(), List.of()),
        conflicts.contains(cve.cveId()))).toList();
  }

  // 같은 CVE를 CPE(NVD)와 OSV/npm이 둘 다 추적하는데 영향 버전 판단이 서로 다르면(NVD CPE는 포함, OSV/GHSA는
  // 제외) 단순히 포함시키는 대신 수동 검토가 필요하다고 표시한다.
  private static Set<String> findVersionConflicts(Connection connection, String packageName, String version, Set<String> cveIds) throws SQLException {
    if (cveIds.isEmpty()) return Set.of();
    String placeholders = String.join(",", java.util.Collections.nCopies(cveIds.size(), "?"));
    Set<String> hasRow = new java.util.HashSet<>();
    Map<String, Boolean> anySatisfied = new HashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(
        "SELECT l.alias, o.introduced, o.fixed, o.last_affected FROM links l JOIN osv_affected o ON o.osv_id = l.record_id "
            + "WHERE l.source = 'osv' AND l.alias IN (" + placeholders + ") AND o.ecosystem = 'npm' AND o.package_name = ?")) {
      int parameter = 1;
      for (String cveId : cveIds) statement.setString(parameter++, cveId);
      statement.setString(parameter, packageName);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) {
          String cveId = rows.getString(1), introduced = rows.getString(2), fixed = rows.getString(3), last = rows.getString(4);
          hasRow.add(cveId);
          boolean satisfies = introduced != null && compareVersions(version, introduced) >= 0
              && (fixed == null || compareVersions(version, fixed) < 0)
              && (last == null || compareVersions(version, last) <= 0);
          anySatisfied.merge(cveId, satisfies, (a, b) -> a || b);
        }
      }
    } catch (SQLException exception) {
      if (!isMissingTable(exception, "osv_affected") && !isMissingTable(exception, "links")) throw exception;
      return Set.of();
    }
    Set<String> conflicts = new java.util.HashSet<>();
    for (String cveId : hasRow) if (!anySatisfied.getOrDefault(cveId, false)) conflicts.add(cveId);
    return conflicts;
  }

  private List<CveMatch> findOsvCves(Connection connection, Candidate candidate, String version) throws SQLException {
    Map<String, String> matches = new LinkedHashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(
        "SELECT osv_id, introduced, fixed, last_affected FROM osv_affected WHERE package_name = ? AND ecosystem = 'npm' ORDER BY osv_id LIMIT " + MAX_CRITERIA_ROWS)) {
      statement.setString(1, candidate.product);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) {
          String osvId = rows.getString(1), introduced = rows.getString(2), fixed = rows.getString(3), lastAffected = rows.getString(4);
          if (introduced == null || compareVersions(version, introduced) < 0
              || (fixed != null && compareVersions(version, fixed) >= 0)
              || (lastAffected != null && compareVersions(version, lastAffected) > 0)) continue;
          List<String> bounds = new ArrayList<>();
          bounds.add(">=" + introduced);
          if (fixed != null) bounds.add("<" + fixed);
          else if (lastAffected != null) bounds.add("<=" + lastAffected);
          matches.putIfAbsent(osvId, String.join(", ", bounds));
          if (matches.size() >= MAX_CVES) break;
        }
      }
    }
    if (matches.isEmpty()) return List.of();
    String placeholders = String.join(",", java.util.Collections.nCopies(matches.size(), "?"));
    Map<String, String> cveIds = new HashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(
        "SELECT record_id, alias FROM links WHERE source = 'osv' AND record_id IN (" + placeholders + ") AND alias LIKE 'CVE-%' ORDER BY record_id, alias")) {
      int parameter = 1;
      for (String osvId : matches.keySet()) statement.setString(parameter++, osvId);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) cveIds.putIfAbsent(rows.getString(1), rows.getString(2));
      }
    } catch (SQLException exception) {
      if (!isMissingTable(exception, "links")) throw exception;
    }
    Set<String> rejected = findRejectedCves(connection, Set.copyOf(cveIds.values()));
    Map<String, String[]> details = findOsvDetails(connection, matches.keySet());
    return matches.entrySet().stream()
        .map(entry -> new java.util.AbstractMap.SimpleEntry<>(entry, cveIds.getOrDefault(entry.getKey(), entry.getKey())))
        .filter(entry -> !rejected.contains(entry.getValue()))
        .map(entry -> {
          String[] detail = details.get(entry.getKey().getKey());
          return new CveMatch(entry.getValue(), "osv:" + candidate.product, true, entry.getKey().getValue(),
              detail == null ? null : detail[0], null, null, detail == null ? null : detail[1], List.of(), false);
        })
        .toList();
  }

  private static Map<String, String[]> findOsvDetails(Connection connection, Set<String> osvIds) throws SQLException {
    if (osvIds.isEmpty()) return Map.of();
    String placeholders = String.join(",", java.util.Collections.nCopies(osvIds.size(), "?"));
    Map<String, String[]> details = new HashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(
        "SELECT osv_id, description, severity FROM osv_detail WHERE osv_id IN (" + placeholders + ")")) {
      int parameter = 1;
      for (String osvId : osvIds) statement.setString(parameter++, osvId);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) details.put(rows.getString(1), new String[] {rows.getString(2), rows.getString(3)});
      }
    } catch (SQLException exception) {
      if (!isMissingTable(exception, "osv_detail")) throw exception;
    }
    return details;
  }

  private static Set<String> findRejectedCves(Connection connection, Set<String> cveIds) throws SQLException {
    if (cveIds.isEmpty()) return Set.of();
    String placeholders = String.join(",", java.util.Collections.nCopies(cveIds.size(), "?"));
    Set<String> rejected = new java.util.HashSet<>();
    try (PreparedStatement statement = connection.prepareStatement(
        "SELECT cve_id FROM cve_detail WHERE cve_id IN (" + placeholders + ") AND description LIKE 'Rejected reason:%'")) {
      int parameter = 1;
      for (String cveId : cveIds) statement.setString(parameter++, cveId);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) rejected.add(rows.getString(1));
      }
    } catch (SQLException exception) {
      if (!isMissingTable(exception, "cve_detail")) throw exception;
    }
    return rejected;
  }

  private static void readCves(Connection connection, String sql, String prefix, String version,
      Map<String, CveMatch> matches, boolean details) throws SQLException {
    try (PreparedStatement statement = connection.prepareStatement(sql)) {
      statement.setString(1, prefix);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) {
          String cveId = rows.getString(1), criteria = rows.getString(2);
          String[] parts = criteria == null ? new String[0] : criteria.split(":", -1);
          if (parts.length < 6) continue;
          String cpeVersion = parts[5];
          boolean bounded = !cpeVersion.equals("*");
          String rangeEvidence = null;
          if (bounded && !version.equalsIgnoreCase(cpeVersion) && !norm(version).equals(norm(cpeVersion))) continue;
          if (!bounded) {
            String si = rows.getString(4), se = rows.getString(5), ei = rows.getString(6), ee = rows.getString(7);
            if (si != null || se != null || ei != null || ee != null) {
              if ((si != null && compareVersions(version, si) < 0) || (se != null && compareVersions(version, se) <= 0)
                  || (ei != null && compareVersions(version, ei) > 0) || (ee != null && compareVersions(version, ee) >= 0)) continue;
              bounded = true;
              List<String> bounds = new ArrayList<>();
              if (si != null) bounds.add(">=" + si);
              if (se != null) bounds.add(">" + se);
              if (ei != null) bounds.add("<=" + ei);
              if (ee != null) bounds.add("<" + ee);
              rangeEvidence = String.join(", ", bounds);
            }
          }
          CveMatch previous = matches.get(cveId);
          if (previous == null || (!previous.versionBounded() && bounded)) {
            int d = details ? 7 : 0;
            matches.put(cveId, new CveMatch(cveId, criteria, bounded, rangeEvidence,
                details ? rows.getString(d + 1) : null, details && rows.getObject(d + 2) != null ? rows.getDouble(d + 2) : null,
                details ? rows.getString(d + 3) : null, details ? rows.getString(d + 4) : null, List.of(), false));
          }
          if (matches.size() >= MAX_CVES) break;
        }
      }
    }
  }

  private static boolean isMissingTable(SQLException exception, String table) {
    return exception.getMessage() != null && exception.getMessage().toLowerCase(Locale.ROOT)
        .contains("no such table: " + table.toLowerCase(Locale.ROOT));
  }

  private static int compareVersions(String a, String b) {
    List<String> left = versionParts(a), right = versionParts(b);
    for (int i = 0; i < Math.max(left.size(), right.size()); i++) {
      String x = i < left.size() ? left.get(i) : "", y = i < right.size() ? right.get(i) : "";
      int comparison = x.matches("\\d+") && y.matches("\\d+")
          ? new java.math.BigInteger(x).compareTo(new java.math.BigInteger(y)) : x.compareToIgnoreCase(y);
      if (comparison != 0) return comparison;
    }
    return 0;
  }

  private static List<String> versionParts(String value) {
    return java.util.Arrays.stream(value.replaceAll("([0-9])([A-Za-z])|([A-Za-z])([0-9])", "$1$3.$2$4").split("[._-]", -1)).toList();
  }

  private Connection openReadOnly() throws Exception {
    String uri = database.toUri().toASCIIString();
    return DriverManager.getConnection("jdbc:sqlite:" + uri + "?mode=ro");
  }

  private static String escapeLike(String value) { return value.replace("!", "!!").replace("%", "!%").replace("_", "!_"); }
  static String norm(String value) { return value.toLowerCase(Locale.ROOT).replaceAll("[\\s._-]+", " ").trim(); }
  private static String tight(String value) { return norm(value).replaceAll("[^a-z0-9]", ""); }

  record Query(String product, String version) {}
  record CveMatch(String cveId, String criteria, boolean versionBounded, String rangeEvidence, String description, Double cvssScore,
      String cvssVector, String cvssSeverity, List<String> references, boolean versionConflict) {
    CveMatch { references = List.copyOf(references == null ? List.of() : references); }
  }
  record CandidateResult(String vendor, String product, int popularity, List<CveMatch> cves, List<String> sources) {
    CandidateResult { sources = List.copyOf(sources == null ? List.of() : sources); }
  }
  record ItemResult(String product, String version, boolean ambiguous, List<CandidateResult> candidates, String error, String note) {
    static ItemResult failure(Query query, String error) {
      return new ItemResult(query == null ? "" : query.product(), query == null ? "" : query.version(), false, List.of(), error, null);
    }
  }
  private record MergeResult(List<Candidate> candidates, List<CandidateResult> results) {}
  private record Pair(String vendor, String product) {}
  private record Candidate(String vendor, String product, int popularity, boolean osv, boolean wordpressOnly) {}
}
