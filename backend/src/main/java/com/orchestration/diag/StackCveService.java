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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Looks up CVEs for a batch of (product, version) pairs via Vulners' audit/software endpoint. */
@Service
class StackCveService {
  private static final int MAX_ITEMS = 25;
  private static final Pattern CVE_ID = Pattern.compile("(?i)^CVE-\\d{4}-\\d{4,}$");
  private final ObjectMapper json;
  private final String vulnersApiKey;
  private final HttpClient client;

  @Autowired
  StackCveService(ObjectMapper json, @Value("${app.vulners.api-key:}") String vulnersApiKey) {
    this(json, vulnersApiKey, HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build());
  }

  StackCveService(ObjectMapper json, String vulnersApiKey, HttpClient client) {
    this.json = json;
    this.vulnersApiKey = vulnersApiKey;
    this.client = client;
  }

  List<StackResult> lookup(List<StackQuery> queries) {
    List<StackQuery> items = queries.stream()
        .filter(q -> q.product() != null && !q.product().isBlank() && q.version() != null && !q.version().isBlank())
        .distinct().limit(MAX_ITEMS).toList();
    if (items.isEmpty()) return List.of();
    if (vulnersApiKey.isBlank()) {
      return items.stream().map(item -> StackResult.failure(item, "Vulners API 키가 설정되지 않았습니다.")).toList();
    }
    try {
      ObjectNode body = json.createObjectNode();
      ArrayNode software = body.putArray("software");
      for (StackQuery item : items) {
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
        return items.stream().map(item -> StackResult.failure(item, "Vulners 조회 실패 (HTTP " + response.statusCode() + ")")).toList();
      }
      Map<String, JsonNode> byKey = new LinkedHashMap<>();
      JsonNode resultArray = json.readTree(response.body()).path("result");
      if (resultArray.isArray()) for (JsonNode entry : resultArray) {
        JsonNode input = entry.path("input");
        byKey.put(key(input.path("product").asText(""), input.path("version").asText("")), entry);
      }
      return items.stream().map(item -> {
        JsonNode entry = byKey.get(key(item.product(), item.version()));
        List<Vulnerability> vulns = entry == null ? List.of() : collectVulnerabilities(entry.path("vulnerabilities"));
        return new StackResult(item.product(), item.version(), vulns, null);
      }).toList();
    } catch (Exception exception) {
      return items.stream().map(item -> StackResult.failure(item, "Vulners 조회 중 오류: " + shortError(exception))).toList();
    }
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
