package com.orchestration.calendar;

import java.time.Instant;
import java.util.List;

public interface CtfEventSource {
  String providerName();
  List<ImportedEvent> fetchUpcoming();

  record ImportedEvent(String sourceKey, String title, Instant startsAt, Instant endsAt, String url, String details) {}
}
