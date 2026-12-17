package com.orchestration.calendar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

@Component
class CtfTimeEventSource implements CtfEventSource {
  private static final String API = "https://ctftime.org/api/v1/events/";
  private final CtfHttpClient http;
  private final ObjectMapper json;

  CtfTimeEventSource(CtfHttpClient http, ObjectMapper json) { this.http = http; this.json = json; }

  @Override public String providerName() { return "CTFtime"; }

  @Override public List<ImportedEvent> fetchUpcoming() {
    long start = Instant.now().minusSeconds(30L * 24 * 60 * 60).getEpochSecond();
    long finish = Instant.now().plusSeconds(366L * 24 * 60 * 60).getEpochSecond();
    Map<String, ImportedEvent> unique = new LinkedHashMap<>();
    long cursor = start;
    long window = 90L * 24 * 60 * 60;
    while (cursor < finish) {
      long windowEnd = Math.min(cursor + window, finish);
      loadWindow(cursor, windowEnd, unique);
      cursor = windowEnd + 1;
    }
    return List.copyOf(unique.values());
  }

  private void loadWindow(long start, long finish, Map<String, ImportedEvent> events) {
    String url = API + "?limit=100&start=" + start + "&finish=" + finish;
    try {
      JsonNode root = json.readTree(http.get(url));
      if (!root.isArray()) throw new IllegalStateException("CTFtime API response was not an array");
      List<ImportedEvent> parsed = new ArrayList<>();
      for (JsonNode item : root) {
        boolean onsite = item.path("onsite").asBoolean(false);
        String location = text(item, "location");
        String restrictions = text(item, "restrictions");
        if (isExcluded(onsite, location, restrictions)) continue;
        String id = text(item, "id");
        String title = text(item, "title");
        Instant begins = parseTime(text(item, "start"));
        Instant ends = parseTime(text(item, "finish"));
        String link = httpUrl(text(item, "url"));
        if (link == null) link = httpUrl(text(item, "ctftime_url"));
        if (id == null || title == null || begins == null || link == null) continue;
        String details = text(item, "format");
        if (onsite) details = append(details, "현장 개최");
        parsed.add(new ImportedEvent("ctftime:" + id, title, begins, ends, link, details));
      }
      if (root.size() >= 100 && finish - start > 24L * 60 * 60) {
        long middle = start + (finish - start) / 2;
        loadWindow(start, middle, events);
        loadWindow(middle + 1, finish, events);
      } else {
        for (ImportedEvent event : parsed) events.putIfAbsent(event.sourceKey(), event);
      }
    } catch (Exception exception) {
      throw new IllegalStateException("CTFtime event feed could not be parsed", exception);
    }
  }

  private String text(JsonNode node, String key) {
    JsonNode value = node.get(key);
    return value == null || value.isNull() ? null : value.asText().trim();
  }

  static boolean isExcluded(boolean onsite, String location, String restrictions) {
    String normalizedRestrictions = restrictions == null ? "" : restrictions.toLowerCase(java.util.Locale.ROOT);
    if (normalizedRestrictions.contains("academic")
        || normalizedRestrictions.contains("high-school")
        || normalizedRestrictions.contains("high school")
        || normalizedRestrictions.contains("student")
        || normalizedRestrictions.contains("invitation")
        || normalizedRestrictions.contains("prequalified")) return true;
    if (!onsite) return false;
    String normalizedLocation = location == null ? "" : location.toLowerCase(java.util.Locale.ROOT);
    return !normalizedLocation.contains("korea") && !normalizedLocation.contains("한국");
  }

  static Instant parseTime(String value) {
    if (value == null || value.isBlank()) return null;
    try { return OffsetDateTime.parse(value).toInstant(); }
    catch (DateTimeParseException ignored) {
      try { return LocalDateTime.parse(value).toInstant(ZoneOffset.UTC); }
      catch (DateTimeParseException alsoIgnored) {
        try { return Instant.parse(value); }
        catch (DateTimeParseException invalid) { return null; }
      }
    }
  }

  private String httpUrl(String value) {
    if (value == null || value.isBlank()) return null;
    try {
      java.net.URI uri = java.net.URI.create(value);
      return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
          && uri.getHost() != null && uri.getUserInfo() == null ? uri.toString() : null;
    } catch (IllegalArgumentException invalid) { return null; }
  }

  private String append(String existing, String value) {
    return existing == null || existing.isBlank() ? value : existing + " · " + value;
  }
}
