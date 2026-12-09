package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class LocalCveLookupServiceTest {
  private static int compareVersions(String a, String b) {
    try {
      var method = LocalCveLookupService.class.getDeclaredMethod("compareVersions", String.class, String.class);
      method.setAccessible(true);
      return (int) method.invoke(null, a, b);
    } catch (ReflectiveOperationException exception) { throw new AssertionError(exception); }
  }
  @TempDir Path temp;
  private LocalCveLookupService service;
  private LocalCveDismissalService dismissals;

  @BeforeEach void setUp() throws Exception {
    Path db = temp.resolve("fixture.db");
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + db);
         Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE cpe_dict(cpe_name_id TEXT, cpe_name TEXT)");
      sql.execute("CREATE TABLE cve_cpe_criteria(cve_id TEXT, match_criteria_id TEXT, criteria TEXT, vulnerable INTEGER, version_start_including TEXT, version_start_excluding TEXT, version_end_including TEXT, version_end_excluding TEXT)");
      sql.execute("CREATE TABLE cpe_match(match_criteria_id TEXT, criteria TEXT)");
      sql.execute("CREATE TABLE osv_affected(osv_id TEXT, ecosystem TEXT, package_name TEXT, introduced TEXT, fixed TEXT, last_affected TEXT)");
      sql.execute("INSERT INTO cpe_dict VALUES ('1','cpe:2.3:a:z-f5:nginx:1.18.0:*:*:*:*:*:*:*')");
      sql.execute("INSERT INTO cpe_dict VALUES ('2','cpe:2.3:a:z-f5:nginx:1.20.0:*:*:*:*:*:*:*')");
      sql.execute("INSERT INTO cpe_dict VALUES ('3','cpe:2.3:a:z-f5:nginx:1.22.0:*:*:*:*:*:*:*')");
      sql.execute("INSERT INTO cpe_dict VALUES ('4','cpe:2.3:a:other:nginx:1.18.0:*:*:*:*:*:*:*')");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-1000','m1','cpe:2.3:a:z-f5:nginx:1.18.0:*:*:*:*:*:*:*',1,NULL,NULL,NULL,NULL)");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-1000','m1b','cpe:2.3:a:z-f5:nginx:*:*:*:*:*:*:*:*',1,NULL,NULL,NULL,NULL)");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-1001','m2','cpe:2.3:a:z-f5:nginx:*:*:*:*:*:*:*:*',1,NULL,NULL,NULL,NULL),('CVE-2024-1003','m4','cpe:2.3:a:z-f5:nginx:*:*:*:*:*:*:*:*',1,'1.0.0',NULL,'4.17.21',NULL),('CVE-2024-1004','m5','cpe:2.3:a:z-f5:nginx:*:*:*:*:*:*:*:*',1,'1.0.0',NULL,'1.17.9',NULL)");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-1002','m3','cpe:2.3:a:z-f5:nginx:9.0:*:*:*:*:*:*:*',1,NULL,NULL,NULL,NULL)");
      sql.execute("INSERT INTO osv_affected VALUES ('GHSA-lodash','npm','lodash','1.0.0','2.0.0',NULL)");
      sql.execute("INSERT INTO osv_affected VALUES ('GHSA-vue','npm','vue','3.0.0',NULL,'3.4.21')");
    }
    dismissals = mock(LocalCveDismissalService.class);
    when(dismissals.countsFor(org.mockito.ArgumentMatchers.anyString())).thenReturn(java.util.Map.of());
    service = new LocalCveLookupService(db.toString(), dismissals);
    service.buildIndex();
  }

  @Test void exactVersionAndUnboundedWildcardAreReturnedSeparately() {
    var result = service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0"))).getFirst();
    assertNull(result.error());
    assertTrue(result.ambiguous());
    assertEquals("z-f5", result.candidates().getFirst().vendor());
    assertEquals(3, result.candidates().getFirst().popularity());
    var cves = result.candidates().getFirst().cves();
    assertTrue(cves.stream().filter(cve -> cve.cveId().endsWith("1000")).findFirst().orElseThrow().versionBounded());
    assertFalse(cves.stream().filter(cve -> cve.cveId().endsWith("1001")).findFirst().orElseThrow().versionBounded());
    assertTrue(cves.stream().noneMatch(cve -> cve.cveId().endsWith("1002")));
    assertNull(result.candidates().getFirst().cves().getFirst().description());
    assertNull(result.candidates().getFirst().cves().getFirst().cvssScore());
    assertNull(result.candidates().getFirst().cves().getFirst().cvssSeverity());
    assertEquals(List.of(), result.candidates().getFirst().cves().getFirst().references());
  }

  @Test void excludesNonVulnerableCpeCriteriaRows() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db"));
         Statement sql = connection.createStatement()) {
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-1099','m9','cpe:2.3:a:z-f5:nginx:*:*:*:*:*:*:*:*',0,NULL,NULL,NULL,NULL)");
    }
    var cves = service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0")))
        .getFirst().candidates().getFirst().cves();
    assertTrue(cves.stream().noneMatch(cve -> cve.cveId().equals("CVE-2024-1099")));
  }

  @Test void wildcardRangesAreFilteredAndReportedWhileMissingRangesStayUnbounded() {
    var cves = service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0"))).getFirst().candidates().getFirst().cves();
    var included = cves.stream().filter(cve -> cve.cveId().endsWith("1003")).findFirst().orElseThrow();
    assertEquals(">=1.0.0, <=4.17.21", included.rangeEvidence());
    assertTrue(cves.stream().noneMatch(cve -> cve.cveId().endsWith("1004")));
    assertNull(cves.stream().filter(cve -> cve.cveId().endsWith("1001")).findFirst().orElseThrow().rangeEvidence());
  }

  @Test void comparesOrdinaryVersionSegmentsNumericallyAndSafely() {
    assertTrue(compareVersions("1.9.0", "1.10.0") < 0);
    assertTrue(compareVersions("4.17", "4.17.1") < 0);
    assertEquals(0, compareVersions("1.2.0", "1.2.0"));
    assertTrue(compareVersions("7.x-1.0", "7.x-1.1") < 0);
  }

  @Test void findsOsvPackageRangesAndResolvesCveAliases() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE links(source TEXT, record_id TEXT, alias TEXT)");
      sql.execute("INSERT INTO links VALUES ('osv','GHSA-lodash','CVE-2025-1234')");
    }
    var result = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "1.5.0"))).getFirst();
    var candidate = result.candidates().stream().filter(c -> c.vendor().equals("npm") && c.product().equals("lodash")).findFirst().orElseThrow();
    var match = candidate.cves().getFirst();
    assertEquals("CVE-2025-1234", match.cveId());
    assertEquals(">=1.0.0, <2.0.0", match.rangeEvidence());
    assertEquals("osv:lodash", match.criteria());
    assertTrue(match.versionBounded());
    assertNull(match.description());
    assertEquals(List.of(), match.references());
  }

  @Test void returnsOsvDescriptionAndSeverityWhenDetailRowExists() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db"));
         Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE osv_detail(osv_id TEXT PRIMARY KEY, description TEXT, severity TEXT)");
      sql.execute("INSERT INTO osv_detail VALUES ('GHSA-lodash','Some lodash vuln description','HIGH')");
    }
    var result = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "1.5.0"))).getFirst();
    var candidate = result.candidates().stream().filter(c -> c.vendor().equals("npm") && c.product().equals("lodash")).findFirst().orElseThrow();
    var match = candidate.cves().getFirst();
    assertEquals("Some lodash vuln description", match.description());
    assertEquals("HIGH", match.cvssSeverity());
  }

  @Test void nonNpmEcosystemDuplicatesAreExcludedFromOsvMatchesAndPopularity() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("INSERT INTO osv_affected VALUES ('ROOT-APP-NPM-GHSA-lodash','Root:npm','lodash','1.0.0','2.0.0',NULL)");
      sql.execute("INSERT INTO osv_affected VALUES ('ECHO-dup-lodash','Echo:npm','lodash','1.0.0','2.0.0',NULL)");
    }
    service = new LocalCveLookupService(temp.resolve("fixture.db").toString(), dismissals);
    service.buildIndex();
    var result = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "1.5.0"))).getFirst();
    var candidate = result.candidates().stream().filter(c -> c.vendor().equals("npm") && c.product().equals("lodash")).findFirst().orElseThrow();
    assertEquals(1, candidate.popularity());
    assertEquals(1, candidate.cves().size());
    assertEquals("GHSA-lodash", candidate.cves().getFirst().cveId());
  }

  @Test void excludesOsvVersionsOutsideFixedRangeAndFallsBackToRawId() {
    var outside = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "2.0.0"))).getFirst();
    var lodash = outside.candidates().stream().filter(c -> c.vendor().equals("npm")).findFirst().orElseThrow();
    assertTrue(lodash.cves().isEmpty());
    var inside = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "1.5.0"))).getFirst();
    assertEquals("GHSA-lodash", inside.candidates().stream().filter(c -> c.vendor().equals("npm")).findFirst().orElseThrow().cves().getFirst().cveId());
  }

  @Test void vueJsInputFindsNpmVueAndLastAffectedIsInclusive() {
    var atBound = service.lookup(List.of(new LocalCveLookupService.Query("Vue.js", "3.4.21"))).getFirst();
    var candidate = atBound.candidates().stream().filter(c -> c.vendor().equals("npm") && c.product().equals("vue")).findFirst().orElseThrow();
    assertEquals("GHSA-vue", candidate.cves().getFirst().cveId());
    assertEquals(">=3.0.0, <=3.4.21", candidate.cves().getFirst().rangeEvidence());
    var above = service.lookup(List.of(new LocalCveLookupService.Query("Vue.js", "3.4.22"))).getFirst();
    var vue = above.candidates().stream().filter(c -> c.vendor().equals("npm")).findFirst().orElseThrow();
    assertTrue(vue.cves().isEmpty());
  }

  @Test void missingOsvTableKeepsCpeIndexUsable() throws Exception {
    Path db = temp.resolve("cpe-only.db");
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + db); Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE cpe_dict(cpe_name_id TEXT, cpe_name TEXT)");
      sql.execute("INSERT INTO cpe_dict VALUES ('1','cpe:2.3:a:vendor:widget:1.0:*:*:*:*:*:*:*')");
      sql.execute("CREATE TABLE cve_cpe_criteria(cve_id TEXT, criteria TEXT, vulnerable INTEGER, version_start_including TEXT, version_start_excluding TEXT, version_end_including TEXT, version_end_excluding TEXT)");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-2000','cpe:2.3:a:vendor:widget:1.0:*:*:*:*:*:*:*',1,NULL,NULL,NULL,NULL)");
    }
    service = new LocalCveLookupService(db.toString(), dismissals);
    service.buildIndex();
    var result = service.lookup(List.of(new LocalCveLookupService.Query("widget", "1.0"))).getFirst();
    assertNull(result.error());
    assertEquals("CVE-2024-2000", result.candidates().getFirst().cves().getFirst().cveId());
  }

  @Test void returnsDetailsAndReferencesWhenPresentAndKeepsNullsWhenNoDetailRowExists() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db"));
         Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE cve_detail(cve_id TEXT PRIMARY KEY, description TEXT, cvss_score REAL, cvss_vector TEXT, cvss_severity TEXT)");
      sql.execute("CREATE TABLE links(source TEXT, record_id TEXT, alias TEXT)");
      sql.execute("INSERT INTO cve_detail VALUES ('CVE-2024-1000','Remote code execution',9.3,'CVSS:3.1/example','CRITICAL')");
      sql.execute("INSERT INTO links VALUES ('exploitdb','12345','CVE-2024-1000')");
      sql.execute("INSERT INTO links VALUES ('github-advisory','GHSA-123','CVE-2024-1000')");
    }
    var cves = service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0")))
        .getFirst().candidates().getFirst().cves();
    var detailed = cves.stream().filter(cve -> cve.cveId().equals("CVE-2024-1000")).findFirst().orElseThrow();
    assertEquals("Remote code execution", detailed.description());
    assertEquals(9.3, detailed.cvssScore());
    assertEquals("CVSS:3.1/example", detailed.cvssVector());
    assertEquals("CRITICAL", detailed.cvssSeverity());
    assertEquals(List.of("exploitdb", "github-advisory"), detailed.references());
    var noDetail = cves.stream().filter(cve -> cve.cveId().equals("CVE-2024-1001")).findFirst().orElseThrow();
    assertNull(noDetail.description());
    assertNull(noDetail.cvssScore());
    assertNull(noDetail.cvssVector());
    assertNull(noDetail.cvssSeverity());
    assertEquals(List.of(), noDetail.references());
  }

  @Test void normalizesCandidateNamesAndReturnsEmptyForNoMatch() {
    var matched = service.lookup(List.of(new LocalCveLookupService.Query("NGINX 1.18.0", "1.18.0"))).getFirst();
    assertEquals("z-f5", matched.candidates().getFirst().vendor());
    var absent = service.lookup(List.of(new LocalCveLookupService.Query("not-a-real-product", "1"))).getFirst();
    assertTrue(absent.candidates().isEmpty());
    assertNull(absent.note());
  }

  @Test void rejectedCveIsExcludedFromCpePathMatches() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE cve_detail(cve_id TEXT PRIMARY KEY, description TEXT, cvss_score REAL, cvss_vector TEXT, cvss_severity TEXT)");
      sql.execute("INSERT INTO cve_detail VALUES ('CVE-2024-1000','Rejected reason: DO NOT USE THIS CANDIDATE NUMBER. ConsultIDs: CVE-2024-1099.',NULL,NULL,NULL)");
    }
    var cves = service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0"))).getFirst().candidates().getFirst().cves();
    assertTrue(cves.stream().noneMatch(cve -> cve.cveId().equals("CVE-2024-1000")));
  }

  @Test void rejectedCveIsExcludedFromOsvPathMatches() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("CREATE TABLE links(source TEXT, record_id TEXT, alias TEXT)");
      sql.execute("INSERT INTO links VALUES ('osv','GHSA-lodash','CVE-2025-9999')");
      sql.execute("CREATE TABLE cve_detail(cve_id TEXT PRIMARY KEY, description TEXT, cvss_score REAL, cvss_vector TEXT, cvss_severity TEXT)");
      sql.execute("INSERT INTO cve_detail VALUES ('CVE-2025-9999','Rejected reason: duplicate',NULL,NULL,NULL)");
    }
    var result = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "1.5.0"))).getFirst();
    var candidate = result.candidates().stream().filter(c -> c.vendor().equals("npm")).findFirst().orElseThrow();
    assertTrue(candidate.cves().isEmpty());
  }

  @Test void sameProductSeenViaCpeAndOsvMergesIntoOneResultWithoutDuplicateCves() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("INSERT INTO cpe_dict VALUES ('5','cpe:2.3:a:lodash:lodash:*:*:*:*:*:*:*:*')");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2025-1234','m6','cpe:2.3:a:lodash:lodash:*:*:*:*:*:*:*:*',1,'1.0.0',NULL,'2.0.0',NULL)");
      sql.execute("CREATE TABLE links(source TEXT, record_id TEXT, alias TEXT)");
      sql.execute("INSERT INTO links VALUES ('osv','GHSA-lodash','CVE-2025-1234')");
    }
    service = new LocalCveLookupService(temp.resolve("fixture.db").toString(), dismissals);
    service.buildIndex();
    var result = service.lookup(List.of(new LocalCveLookupService.Query("lodash", "1.5.0"))).getFirst();
    assertFalse(result.ambiguous());
    assertEquals(1, result.candidates().size(), result.toString());
    var merged = result.candidates().getFirst();
    assertEquals("lodash", merged.vendor());
    assertEquals(List.of("CVE-2025-1234"), merged.cves().stream().map(LocalCveLookupService.CveMatch::cveId).toList());
    assertTrue(merged.sources().contains("NVD/CPE"));
    assertTrue(merged.sources().contains("OSV/npm"));
  }

  @Test void knownSaasProductsWithNoCandidatesGetAnExplanatoryNoteInsteadOfPlainEmpty() {
    var result = service.lookup(List.of(new LocalCveLookupService.Query("Microsoft Clarity", "0.8.78"))).getFirst();
    assertTrue(result.candidates().isEmpty());
    assertNull(result.error());
    assertNotNull(result.note());
    assertTrue(result.note().contains("SaaS"));
  }

  @Test void versionRangeConflictBetweenCpeAndOsvIsFlaggedNotSilentlyIncluded() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("INSERT INTO cpe_dict VALUES ('6','cpe:2.3:a:acme:widgetpkg:*:*:*:*:*:*:*:*')");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2025-5555','m7','cpe:2.3:a:acme:widgetpkg:*:*:*:*:*:*:*:*',1,'1.0.0',NULL,'5.0.0',NULL)");
      sql.execute("INSERT INTO osv_affected VALUES ('GHSA-widget','npm','widgetpkg','3.0.0',NULL,NULL)");
      sql.execute("CREATE TABLE links(source TEXT, record_id TEXT, alias TEXT)");
      sql.execute("INSERT INTO links VALUES ('osv','GHSA-widget','CVE-2025-5555')");
    }
    service = new LocalCveLookupService(temp.resolve("fixture.db").toString(), dismissals);
    service.buildIndex();
    var result = service.lookup(List.of(new LocalCveLookupService.Query("widgetpkg", "2.0.0"))).getFirst();
    assertEquals(1, result.candidates().size(), result.toString());
    var cve = result.candidates().getFirst().cves().stream().filter(c -> c.cveId().equals("CVE-2025-5555")).findFirst().orElseThrow();
    assertTrue(cve.versionConflict());
  }

  @Test void wordpressOnlyCpeProductGetsAGenericMappingCaveat() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("INSERT INTO cpe_dict VALUES ('7','cpe:2.3:a:acme:wpwidget:1.0:*:*:*:*:wordpress:*:*')");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2025-7777','m8','cpe:2.3:a:acme:wpwidget:1.0:*:*:*:*:wordpress:*:*',1,NULL,NULL,NULL,NULL)");
    }
    service = new LocalCveLookupService(temp.resolve("fixture.db").toString(), dismissals);
    service.buildIndex();
    var result = service.lookup(List.of(new LocalCveLookupService.Query("wpwidget", "1.0"))).getFirst();
    assertFalse(result.candidates().isEmpty());
    assertNotNull(result.note());
    assertTrue(result.note().contains("WordPress"));
  }

  @Test void knownSaasProductsWithAFalsePositiveCandidateGetAWarningNoteNotSuppression() throws Exception {
    try (var connection = DriverManager.getConnection("jdbc:sqlite:" + temp.resolve("fixture.db")); Statement sql = connection.createStatement()) {
      sql.execute("INSERT INTO cpe_dict VALUES ('5','cpe:2.3:a:microsoft:clarity:0.8.78:*:*:*:*:wordpress:*:*')");
      sql.execute("INSERT INTO cve_cpe_criteria VALUES ('CVE-2024-0590','m6','cpe:2.3:a:microsoft:clarity:0.8.78:*:*:*:*:wordpress:*:*',1,NULL,NULL,NULL,NULL)");
    }
    service = new LocalCveLookupService(temp.resolve("fixture.db").toString(), dismissals);
    service.buildIndex();
    var result = service.lookup(List.of(new LocalCveLookupService.Query("Microsoft Clarity", "0.8.78"))).getFirst();
    assertFalse(result.candidates().isEmpty());
    assertNotNull(result.note());
    assertTrue(result.note().contains("SaaS"));
  }

  @Test void malformedAndOversizedInputsReturnSafeErrors() {
    var blank = service.lookup(List.of(new LocalCveLookupService.Query(" ", "1"))).getFirst();
    assertNotNull(blank.error());
    var tooLong = service.lookup(List.of(new LocalCveLookupService.Query("x".repeat(201), "1"))).getFirst();
    assertNotNull(tooLong.error());
    var garbage = service.lookup(List.of(new LocalCveLookupService.Query("%_!'; DROP TABLE cpe_dict;--", "1"))).getFirst();
    assertNull(garbage.error());
    assertTrue(service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0"))).getFirst().candidates().size() > 0);
  }

  @Test void truncatesBatchesAtSixtyItemsWithATrailingNotice() {
    List<LocalCveLookupService.Query> queries = java.util.stream.IntStream.range(0, 61)
        .mapToObj(i -> new LocalCveLookupService.Query("nginx", "1.18.0")).toList();
    var results = service.lookup(queries);
    assertEquals(61, results.size());
    assertNull(results.get(59).error());
    var notice = results.getLast();
    assertEquals("입력 개수 제한", notice.product());
    assertEquals("", notice.version());
    assertFalse(notice.ambiguous());
    assertEquals(List.of(), notice.candidates());
    assertTrue(notice.error().contains("61개 중 상위 60개"));
    assertNull(notice.note());
  }

  @Test void dismissalCountsMovePopularCandidateBelowUndismissedCandidateOnlyForSameNormalizedInput() {
    when(dismissals.countsFor("nginx")).thenReturn(java.util.Map.of("z-f5\u0000nginx", 1));
    var dismissed = service.lookup(List.of(new LocalCveLookupService.Query("nginx", "1.18.0"))).getFirst();
    assertEquals("other", dismissed.candidates().getFirst().vendor());
    var differentInput = service.lookup(List.of(new LocalCveLookupService.Query("z-f5 nginx", "1.18.0"))).getFirst();
    assertEquals("z-f5", differentInput.candidates().getFirst().vendor());
  }
}
