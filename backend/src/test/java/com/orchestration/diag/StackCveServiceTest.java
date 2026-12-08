package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpClient.Version;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSession;
import org.junit.jupiter.api.Test;

class StackCveServiceTest {
  private final ObjectMapper json = new ObjectMapper();

  private static VulnersCacheService missingCache() {
    VulnersCacheService cache = mock(VulnersCacheService.class);
    when(cache.get(any(), any())).thenReturn(Optional.empty());
    return cache;
  }

  @Test
  void returnsVulnerabilitiesMatchedBackToTheirInputItem() throws Exception {
    String body = """
        {"result":[
          {"input":{"product":"apache tomcat","version":"9.0.1"},"vulnerabilities":[
            {"id":"CVE-2020-17527","title":"CVE-2020-17527","short_description":"HTTP/2 header reuse"}
          ]},
          {"input":{"product":"jquery","version":"3.3.1"},"vulnerabilities":[]}
        ]}
        """;
    FakeHttpClient client = new FakeHttpClient(200, body);
    VulnersCacheService cache = missingCache();
    StackCveService service = new StackCveService(json, "key", cache, client);
    List<StackCveService.StackResult> results = service.lookup(List.of(
        new StackCveService.StackQuery("apache tomcat", "9.0.1"),
        new StackCveService.StackQuery("jquery", "3.3.1")));
    assertEquals(2, results.size());
    assertEquals(1, results.get(0).vulnerabilities().size());
    assertEquals("CVE-2020-17527", results.get(0).vulnerabilities().get(0).cveId());
    assertTrue(results.get(1).vulnerabilities().isEmpty());
    // Every lookup (even a zero-CVE one) gets cached so the next visit doesn't re-spend Vulners credits.
    verify(cache).put(eq("stack-cve:apache tomcat\u00009.0.1"), any());
    verify(cache).put(eq("stack-cve:jquery\u00003.3.1"), any());
  }

  @Test
  void fillsInZeroCveResultWhenVulnersOmitsAnUnmatchedItem() throws Exception {
    // Vulners drops an item from "result" entirely when it matches nothing — not an empty entry.
    FakeHttpClient client = new FakeHttpClient(200, "{\"result\":[]}");
    StackCveService service = new StackCveService(json, "key", missingCache(), client);
    List<StackCveService.StackResult> results = service.lookup(List.of(new StackCveService.StackQuery("unknownthing", "1.0")));
    assertEquals(1, results.size());
    assertTrue(results.get(0).vulnerabilities().isEmpty());
    assertNull(results.get(0).error());
  }

  @Test
  void returnsErrorPerItemWhenApiKeyMissing() {
    StackCveService service = new StackCveService(json, "", missingCache(), new FakeHttpClient(200, "{}"));
    List<StackCveService.StackResult> results = service.lookup(List.of(new StackCveService.StackQuery("nginx", "1.18.0")));
    assertEquals("Vulners API 키가 설정되지 않았습니다.", results.get(0).error());
  }

  @Test
  void dropsBlankItemsAndReturnsEmptyListForNoValidInput() {
    StackCveService service = new StackCveService(json, "key", missingCache(), new FakeHttpClient(200, "{}"));
    List<StackCveService.StackResult> results = service.lookup(List.of(new StackCveService.StackQuery("", "")));
    assertTrue(results.isEmpty());
  }

  @Test
  void usesCachedResultWithoutCallingVulnersAgain() throws Exception {
    VulnersCacheService cache = mock(VulnersCacheService.class);
    when(cache.get(eq("stack-cve:nginx\u00001.18.0"), any(Duration.class)))
        .thenReturn(Optional.of("[{\"cveId\":\"CVE-2021-1234\",\"title\":\"t\",\"description\":\"d\"}]"));
    FakeHttpClient client = new FakeHttpClient(200, "{}");
    StackCveService service = new StackCveService(json, "key", cache, client);
    List<StackCveService.StackResult> results = service.lookup(List.of(new StackCveService.StackQuery("nginx", "1.18.0")));
    assertEquals(1, results.get(0).vulnerabilities().size());
    assertEquals("CVE-2021-1234", results.get(0).vulnerabilities().get(0).cveId());
    assertTrue(client.sendCount == 0, "a cache hit must not spend a Vulners credit");
  }

  private static final class FakeHttpClient extends HttpClient {
    private final int status;
    private final String body;
    int sendCount;
    FakeHttpClient(int status, String body) { this.status = status; this.body = body; }
    @Override public <T> HttpResponse<T> send(HttpRequest request, HttpResponse.BodyHandler<T> handler) {
      sendCount++;
      return new FakeResponse<>(request, status, (T) body);
    }
    @Override public <T> CompletableFuture<HttpResponse<T>> sendAsync(HttpRequest request, HttpResponse.BodyHandler<T> handler) { throw new UnsupportedOperationException(); }
    @Override public <T> CompletableFuture<HttpResponse<T>> sendAsync(HttpRequest request, HttpResponse.BodyHandler<T> handler, HttpResponse.PushPromiseHandler<T> pushPromiseHandler) { throw new UnsupportedOperationException(); }
    @Override public Optional<java.net.CookieHandler> cookieHandler() { return Optional.empty(); }
    @Override public Optional<java.time.Duration> connectTimeout() { return Optional.empty(); }
    @Override public Redirect followRedirects() { return Redirect.NEVER; }
    @Override public Optional<java.net.ProxySelector> proxy() { return Optional.empty(); }
    @Override public SSLContext sslContext() { return null; }
    @Override public SSLParameters sslParameters() { return new SSLParameters(); }
    @Override public Optional<java.net.Authenticator> authenticator() { return Optional.empty(); }
    @Override public Version version() { return Version.HTTP_1_1; }
    @Override public Optional<Executor> executor() { return Optional.empty(); }
  }

  private record FakeResponse<T>(HttpRequest request, int statusCode, T body) implements HttpResponse<T> {
    @Override public Optional<HttpResponse<T>> previousResponse() { return Optional.empty(); }
    @Override public HttpHeaders headers() { return HttpHeaders.of(Map.of(), (name, value) -> true); }
    @Override public Optional<SSLSession> sslSession() { return Optional.empty(); }
    @Override public URI uri() { return request.uri(); }
    @Override public Version version() { return Version.HTTP_1_1; }
  }
}
