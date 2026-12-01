package com.orchestration.calendar;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Writes one calendar event in its own transaction. A uniqueness conflict must roll back only this
 * insert, not poison the parent collection-extraction or CTF-sync transaction that catches it.
 */
@Service
class SecurityCalendarEventWriter {
  private final SecurityCalendarEventRepository events;

  SecurityCalendarEventWriter(SecurityCalendarEventRepository events) {
    this.events = events;
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  void insert(SecurityCalendarEvent event) {
    events.saveAndFlush(event);
  }
}
