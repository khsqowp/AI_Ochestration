package com.orchestration.calendar;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
class DreamhackCtfEventSource implements CtfEventSource {
  private static final String API = "https://dreamhack.io/api/v1/ctf/ctfs/?page_size=50&ordering=-starts_at";
  private static final String BASE = "https://dreamhack.io";
  private final CtfHttpClient http;
  private final ObjectMapper json;

  DreamhackCtfEventSource(CtfHttpClient http, ObjectMapper json) {
    this.http = http;
    this.json = json;
  }

  @Override public String providerName() { return "Dreamhack"; }

  @Override public List<ImportedEvent> fetchUpcoming() {
    try {
      JsonNode root = json.readTree(http.get(API));
      JsonNode results = root.path("results");
      if (!results.isArray()) throw new IllegalStateException("Dreamhack API results was not an array");
      Instant now = Instant.now();
      List<ImportedEvent> events = new ArrayList<>();
      for (JsonNode item : results) {
        ImportedEvent event = parseEvent(item);
        if (event != null && isUpcoming(event, now)) events.add(event);
      }
      return List.copyOf(events);
    } catch (Exception exception) {
      if (exception instanceof IllegalStateException stateException) throw stateException;
      throw new IllegalStateException("Dreamhack event feed could not be parsed", exception);
    }
  }

  static ImportedEvent parseEvent(JsonNode item) {
    if (item.path("is_restricted").asBoolean(false)) return null;
    JsonNode idNode = item.get("id");
    if (idNode == null || !idNode.canConvertToLong() || idNode.asLong() < 0) return null;
    String id = idNode.asText();
    String title = text(item, "title");
    Instant startsAt = parseTime(text(item, "starts_at"));
    if (title == null || startsAt == null) return null;
    return new ImportedEvent("dreamhack:" + id, title, startsAt, parseTime(text(item, "ends_at")),
        BASE + "/ctf/" + id, text(item, "organized_by"));
  }

  static Instant parseTime(String value) {
    if (value == null || value.isBlank()) return null;
    try { return OffsetDateTime.parse(value).toInstant(); }
    catch (DateTimeParseException invalid) { return null; }
  }

  static boolean isUpcoming(ImportedEvent event, Instant now) {
    return event.endsAt() == null || !event.endsAt().isBefore(now);
  }

  private static String text(JsonNode item, String field) {
    JsonNode value = item.get(field);
    if (value == null || !value.isTextual()) return null;
    String text = value.asText().trim();
    return text.isEmpty() ? null : text;
  }
}
