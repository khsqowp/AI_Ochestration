package com.orchestration.calendar;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
class DreamhackCtfEventSource implements CtfEventSource {
  private static final Logger log = LoggerFactory.getLogger(DreamhackCtfEventSource.class);
  private static final String BASE = "https://dreamhack.io";
  private static final Pattern EVENT_LINK = Pattern.compile("(?is)<a\\b[^>]*href=['\\\"]((?:https://dreamhack\\.io)?/(?:ctf/\\d+|career/competitions/[^'\\\"?#]+))[^>]*>(.*?)</a>");
  private static final Pattern DATE_FIELD = Pattern.compile("(?i)['\\\"](?:startDate|start_date|startAt|startsAt|startTime|start_time|start_at|started_at|begin_at|endDate|end_date|endAt|endsAt|endTime|end_time|end_at|ended_at|finish_at)['\\\"]\\s*:\\s*['\\\"]([^'\\\"]+)['\\\"]");
  private static final ZoneId DREAMHACK_ZONE = ZoneId.of("Asia/Seoul");
  private final CtfHttpClient http;

  DreamhackCtfEventSource(CtfHttpClient http) { this.http = http; }

  @Override public String providerName() { return "Dreamhack"; }

  @Override public List<ImportedEvent> fetchUpcoming() {
    String listing = http.get(BASE + "/ctf");
    Map<String, String> links = new LinkedHashMap<>();
    Matcher matcher = EVENT_LINK.matcher(listing);
    while (matcher.find() && links.size() < 30) {
      String href = matcher.group(1).replaceFirst("^https://dreamhack\\.io", "");
      String title = plainText(matcher.group(2));
      if (!title.isBlank()) links.putIfAbsent(href, title);
    }

    List<ImportedEvent> events = new ArrayList<>();
    int failedDetails = 0;
    for (Map.Entry<String, String> link : links.entrySet()) {
      try {
        String html = http.get(BASE + link.getKey());
        ImportedEvent event = parseEvent(link.getKey(), link.getValue(), html);
        if (event != null && (event.endsAt() == null || !event.endsAt().isBefore(Instant.now()))) events.add(event);
      } catch (Exception ignored) {
        failedDetails++;
        // One stale/unavailable event page must not discard the rest of the public listing.
      }
    }
    if (failedDetails > 0) {
      log.warn("dreamhack_ctf_detail_fetch_partial_failure listed={} imported={} failed={}",
          links.size(), events.size(), failedDetails);
    }
    return events;
  }

  static ImportedEvent parseEvent(String path, String listingTitle, String html) {
    String startValue = null;
    String endValue = null;
    Matcher fields = DATE_FIELD.matcher(html);
    while (fields.find()) {
      String key = fields.group().substring(0, fields.group().indexOf(':')).toLowerCase();
      if (key.contains("start")) startValue = fields.group(1);
      if (key.contains("end")) endValue = fields.group(1);
    }
    Instant start = parseDreamhackTime(startValue);
    if (start == null) return null;
    Instant end = parseDreamhackEndTime(endValue);
    if (end != null && end.isBefore(start)) return null;
    String title = listingTitle == null || listingTitle.isBlank() ? path : listingTitle;
    return new ImportedEvent("dreamhack:" + path, title, start, end, BASE + path, "");
  }

  static Instant parseDreamhackTime(String value) {
    if (value == null || value.isBlank()) return null;
    try { return OffsetDateTime.parse(value).toInstant(); }
    catch (DateTimeParseException ignored) {
      try { return Instant.parse(value); }
      catch (DateTimeParseException alsoIgnored) {
        try { return LocalDateTime.parse(value).atZone(DREAMHACK_ZONE).toInstant(); }
        catch (DateTimeParseException invalidDateTime) {
          try { return LocalDate.parse(value).atStartOfDay(DREAMHACK_ZONE).toInstant(); }
          catch (DateTimeParseException invalidDate) { return null; }
        }
      }
    }
  }

  private static Instant parseDreamhackEndTime(String value) {
    if (value == null || value.isBlank()) return null;
    try { return LocalDate.parse(value).atTime(LocalTime.MAX).atZone(DREAMHACK_ZONE).toInstant(); }
    catch (DateTimeParseException notDateOnly) { return parseDreamhackTime(value); }
  }

  private static String plainText(String value) {
    return value.replaceAll("(?is)<[^>]*>", " ").replace("&amp;", "&").replace("&quot;", "\"")
        .replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">")
        .replaceAll("\\s+", " ").trim();
  }
}
