package com.orchestration.calendar;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.springframework.stereotype.Component;

@Component
class CtfHttpClient {
  private final HttpClient client = HttpClient.newBuilder()
      .connectTimeout(Duration.ofSeconds(8))
      .followRedirects(HttpClient.Redirect.NEVER)
      .build();

  String get(String url) {
    URI uri = URI.create(url);
    if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
        || !(uri.getHost().equalsIgnoreCase("ctftime.org") || uri.getHost().equalsIgnoreCase("dreamhack.io"))) {
      throw new IllegalArgumentException("CTF source URL is not allowlisted");
    }
    HttpRequest request = HttpRequest.newBuilder(uri)
        .timeout(Duration.ofSeconds(15))
        .header("User-Agent", "OchestrationCalendar/1.0 (personal event calendar)")
        .header("Accept", "application/json,text/html;q=0.9")
        .GET().build();
    try {
      HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new IllegalStateException("CTF source returned HTTP " + response.statusCode());
      }
      if (response.body().length() > 3_000_000) throw new IllegalStateException("CTF source response exceeded 3 MB");
      return response.body();
    } catch (IOException exception) {
      throw new IllegalStateException("Could not read CTF source", exception);
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("CTF source request interrupted", exception);
    }
  }
}
