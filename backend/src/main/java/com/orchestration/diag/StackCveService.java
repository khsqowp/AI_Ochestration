package com.orchestration.diag;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import com.fasterxml.jackson.core.type.TypeReference;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Looks up CVEs for a batch of (product, version) pairs via Vulners' audit/software endpoint.
 * Vulners bills per lookup string, so results are cached by (product, version) to avoid re-spending
 * credits on repeat lookups of the same software. */
@Service
class StackCveService {
  private static final int MAX_ITEMS = 25;
  // CVE lists for a given software version rarely change day to day; 14 days balances freshness
  // against not re-billing the same lookup on every repeat visit to the tile.
  private static final Duration CACHE_TTL = Duration.ofDays(14);
  private static final Pattern CVE_ID = Pattern.compile("(?i)^CVE-\\d{4}-\\d{4,}$");
  private final ObjectMapper json;
  private final String vulnersApiKey;
  private final HttpClient client;
  private final VulnersCacheService cache;

  @Autowired
  StackCveService(ObjectMapper json, @Value("${app.vulners.api-key:}") String vulnersApiKey, VulnersCacheService cache) {
    this(json, vulnersApiKey, cache, HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build());
  }

  StackCveService(ObjectMapper json, String vulnersApiKey, VulnersCacheService cache, HttpClient client) {
    this.json = json;
    this.vulnersApiKey = vulnersApiKey;
    this.cache = cache;
    this.client = client;
  }

  List<StackResult> lookup(List<StackQuery> queries) {
    List<StackQuery> items = queries.stream()
        .filter(q -> q.product() != null && !q.product().isBlank() && q.version() != null && !q.version().isBlank())
        .distinct().limit(MAX_ITEMS).toList();
    if (items.isEmpty()) return List.of();

    Map<String, StackResult> cached = new LinkedHashMap<>();
    List<StackQuery> toFetch = new ArrayList<>();
    for (StackQuery item : items) {
      String cacheKey = key(item.product(), item.version());
      Optional<List<Vulnerability>> hit = cache.get("stack-cve:" + cacheKey, CACHE_TTL).flatMap(this::deserializeVulns);
      if (hit.isPresent()) cached.put(cacheKey, new StackResult(item.product(), item.version(), hit.get(), null));
      else toFetch.add(item);
    }
    if (toFetch.isEmpty()) return items.stream().map(item -> cached.get(key(item.product(), item.version()))).toList();

    if (vulnersApiKey.isBlank()) {
      return items.stream().map(item -> cached.getOrDefault(key(item.product(), item.version()),
          StackResult.failure(item, "Vulners API 키가 설정되지 않았습니다."))).toList();
    }
    try {
      ObjectNode body = json.createObjectNode();
      ArrayNode software = body.putArray("software");
      for (StackQuery item : toFetch) {
        ObjectNode entry = software.addObject();
        entry.put("product", item.product());
        entry.put("version", item.version());
      }
      body.putArray("fields").add("title").add("short_description").add("description");
      HttpRequest request = HttpRequest.newBuilder(URI.create("https://vulners.com/api/v4/audit/software/"))
          .timeout(Duration.ofSeconds(20)).header("X-Api-Key", vulnersApiKey).header("Content-Type", "application/json")
          .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body), StandardCharsets.UTF_8)).build();
      HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        String message = "Vulners 조회 실패 (HTTP " + response.statusCode() + ")";
        return items.stream().map(item -> cached.getOrDefault(key(item.product(), item.version()), StackResult.failure(item, message))).toList();
      }
      Map<String, JsonNode> byKey = new LinkedHashMap<>();
      JsonNode resultArray = json.readTree(response.body()).path("result");
      if (resultArray.isArray()) for (JsonNode entry : resultArray) {
        JsonNode input = entry.path("input");
        byKey.put(key(input.path("product").asText(""), input.path("version").asText("")), entry);
      }
      for (StackQuery item : toFetch) {
        String cacheKey = key(item.product(), item.version());
        JsonNode entry = byKey.get(cacheKey);
        List<Vulnerability> vulns = entry == null ? List.of() : collectVulnerabilities(entry.path("vulnerabilities"));
        cached.put(cacheKey, new StackResult(item.product(), item.version(), vulns, null));
        try { cache.put("stack-cve:" + cacheKey, json.writeValueAsString(vulns)); } catch (Exception ignored) { }
      }
      return items.stream().map(item -> cached.get(key(item.product(), item.version()))).toList();
    } catch (Exception exception) {
      String message = "Vulners 조회 중 오류: " + shortError(exception);
      return items.stream().map(item -> cached.getOrDefault(key(item.product(), item.version()), StackResult.failure(item, message))).toList();
    }
  }

  private Optional<List<Vulnerability>> deserializeVulns(String serialized) {
    try { return Optional.of(json.readValue(serialized, new TypeReference<List<Vulnerability>>() {})); }
    catch (Exception corrupt) { return Optional.empty(); }
  }

  private List<Vulnerability> collectVulnerabilities(JsonNode array) {
    List<Vulnerability> list = new ArrayList<>();
    if (!array.isArray()) return list;
    for (JsonNode v : array) {
      String cveId = v.path("id").asText("");
      if (!CVE_ID.matcher(cveId).matches()) continue;
      String title = textOrNull(v.path("title"));
      String description = textOrNull(v.path("short_description"));
      if (description == null) description = textOrNull(v.path("description"));
      list.add(new Vulnerability(cveId.toUpperCase(Locale.ROOT), title != null ? title : cveId, description != null ? description : ""));
    }
    return list;
  }

  private String key(String product, String version) {
    return product.trim().toLowerCase(Locale.ROOT) + "\u0000" + version.trim().toLowerCase(Locale.ROOT);
  }

  private String textOrNull(JsonNode node) { return node.isTextual() && !node.asText().isBlank() ? node.asText() : null; }

  private String shortError(Exception exception) {
    String message = exception.getMessage();
    String value = exception.getClass().getSimpleName() + (message == null ? "" : ": " + message);
    return value.length() > 120 ? value.substring(0, 120) : value;
  }

  record StackQuery(String product, String version) {}
  record Vulnerability(String cveId, String title, String description) {}
  record StackResult(String product, String version, List<Vulnerability> vulnerabilities, String error) {
    static StackResult failure(StackQuery q, String error) { return new StackResult(q.product(), q.version(), List.of(), error); }
  }
}
