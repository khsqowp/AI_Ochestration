package com.orchestration.diag;

import jakarta.annotation.PostConstruct;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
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
  private static final int MAX_ITEMS = 25;
  static final int MAX_LENGTH = 200;
  private static final int MAX_CVES = 200;
  private static final int MAX_CRITERIA_ROWS = 20_000;
  private static final Pattern VERSION = Pattern.compile("^[0-9][0-9a-zA-Z._-]*$");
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
      while (rows.next()) {
        String cpe = rows.getString(1);
        String[] parts = cpe == null ? new String[0] : cpe.split(":", -1);
        if (parts.length < 6 || parts[0].equals("cpe") == false || parts[1].equals("2.3") == false) continue;
        String vendor = parts[3], product = parts[4];
        if (vendor.isBlank() || product.isBlank() || vendor.equals("*") || product.equals("*")) continue;
        counts.merge(new Pair(vendor, product), 1, Integer::sum);
      }
      Map<String, List<Candidate>> built = new HashMap<>();
      counts.forEach((pair, count) -> {
        Candidate candidate = new Candidate(pair.vendor, pair.product, count);
        for (String key : List.of(norm(pair.product), tight(pair.product),
            norm(pair.vendor) + " " + norm(pair.product), tight(pair.vendor + pair.product))) {
          if (!key.isBlank()) built.computeIfAbsent(key, ignored -> new ArrayList<>()).add(candidate);
        }
      });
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
    return queries.stream().limit(MAX_ITEMS).map(this::lookup).toList();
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
    if (candidates.isEmpty()) return new ItemResult(query.product(), query.version(), false, List.of(), null);
    try (Connection connection = openReadOnly()) {
      List<CandidateResult> results = new ArrayList<>();
      for (Candidate candidate : candidates) {
        results.add(new CandidateResult(candidate.vendor, candidate.product, candidate.popularity,
            findCves(connection, candidate, query.version())));
      }
      Map<String, Integer> counts = dismissals.countsFor(norm(query.product()));
      results.sort(Comparator.comparingInt(candidate -> counts.getOrDefault(
          candidate.vendor() + "\u0000" + candidate.product(), 0)));
      return new ItemResult(query.product(), query.version(), candidates.size() > 1, results, null);
    } catch (Exception exception) {
      return ItemResult.failure(query, "로컬 CVE 조회에 실패했습니다.");
    }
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
    String sql = "SELECT cve_id, criteria FROM cve_cpe_criteria WHERE criteria LIKE ? ESCAPE '!' ORDER BY cve_id LIMIT " + MAX_CRITERIA_ROWS;
    Map<String, CveMatch> matches = new LinkedHashMap<>();
    try (PreparedStatement statement = connection.prepareStatement(sql)) {
      statement.setString(1, prefix);
      try (ResultSet rows = statement.executeQuery()) {
        while (rows.next()) {
          String cveId = rows.getString(1), criteria = rows.getString(2);
          String[] parts = criteria == null ? new String[0] : criteria.split(":", -1);
          if (parts.length < 6) continue;
          String cpeVersion = parts[5];
          boolean bounded = !cpeVersion.equals("*");
          if (bounded && !version.equalsIgnoreCase(cpeVersion) && !norm(version).equals(norm(cpeVersion))) continue;
          CveMatch previous = matches.get(cveId);
          if (previous == null || (!previous.versionBounded() && bounded)) {
            matches.put(cveId, new CveMatch(cveId, criteria, bounded));
          }
          if (matches.size() >= MAX_CVES) break;
        }
      }
    }
    return List.copyOf(matches.values());
  }

  private Connection openReadOnly() throws Exception {
    String uri = database.toUri().toASCIIString();
    return DriverManager.getConnection("jdbc:sqlite:" + uri + "?mode=ro");
  }

  private static String escapeLike(String value) { return value.replace("!", "!!").replace("%", "!%").replace("_", "!_"); }
  static String norm(String value) { return value.toLowerCase(Locale.ROOT).replaceAll("[\\s._-]+", " ").trim(); }
  private static String tight(String value) { return norm(value).replaceAll("[^a-z0-9]", ""); }

  record Query(String product, String version) {}
  record CveMatch(String cveId, String criteria, boolean versionBounded) {}
  record CandidateResult(String vendor, String product, int popularity, List<CveMatch> cves) {}
  record ItemResult(String product, String version, boolean ambiguous, List<CandidateResult> candidates, String error) {
    static ItemResult failure(Query query, String error) {
      return new ItemResult(query == null ? "" : query.product(), query == null ? "" : query.version(), false, List.of(), error);
    }
  }
  private record Pair(String vendor, String product) {}
  private record Candidate(String vendor, String product, int popularity) {}
}
