package com.orchestration.calendar;

import java.net.URI;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class CtfCalendarSyncService {
  private static final Logger log = LoggerFactory.getLogger(CtfCalendarSyncService.class);
  private final List<CtfEventSource> sources;
  private final SecurityCalendarService calendar;

  CtfCalendarSyncService(List<CtfEventSource> sources, SecurityCalendarService calendar) {
    this.sources = sources;
    this.calendar = calendar;
  }

  @Scheduled(initialDelayString = "${app.security-calendar.ctf-initial-delay-ms:20000}",
      fixedDelayString = "${app.security-calendar.ctf-sync-delay-ms:86400000}")
  public void syncUpcoming() {
    for (CtfEventSource source : sources) {
      try {
        List<CtfEventSource.ImportedEvent> imported = source.fetchUpcoming();
        int accepted = 0;
        for (CtfEventSource.ImportedEvent event : imported) {
          if (!isValid(event)) continue;
          calendar.upsertCtfEvent(event, source.providerName());
          accepted++;
        }
        log.info("security_calendar_ctf_sync_completed provider={} received={} accepted={}",
            source.providerName(), imported.size(), accepted);
      } catch (Exception exception) {
        log.warn("security_calendar_ctf_sync_failed provider={}", source.providerName(), exception);
      }
    }
  }

  private boolean isValid(CtfEventSource.ImportedEvent event) {
    if (event == null || blank(event.sourceKey()) || blank(event.title()) || event.title().length() > 200
        || event.startsAt() == null || (event.endsAt() != null && event.endsAt().isBefore(event.startsAt()))
        || blank(event.url())) return false;
    try {
      URI uri = URI.create(event.url());
      return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
          && uri.getHost() != null && uri.getUserInfo() == null;
    } catch (IllegalArgumentException invalidUrl) {
      return false;
    }
  }

  private boolean blank(String value) { return value == null || value.isBlank(); }
}
