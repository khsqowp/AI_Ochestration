package com.orchestration.calendar;

import static org.mockito.Mockito.*;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class CtfCalendarSyncServiceTest {
  @Test
  void importsEachSourceAndContinuesWhenOneSourceFails() {
    CtfEventSource unavailable = mock(CtfEventSource.class);
    when(unavailable.providerName()).thenReturn("Dreamhack");
    when(unavailable.fetchUpcoming()).thenThrow(new IllegalStateException("temporarily unavailable"));

    CtfEventSource available = mock(CtfEventSource.class);
    when(available.providerName()).thenReturn("CTFtime");
    var event = new CtfEventSource.ImportedEvent(
        "ctftime:123", "Example CTF", Instant.parse("2027-01-10T09:00:00Z"),
        Instant.parse("2027-01-11T09:00:00Z"), "https://example.org/ctf", "Jeopardy");
    when(available.fetchUpcoming()).thenReturn(List.of(event));

    SecurityCalendarService calendar = mock(SecurityCalendarService.class);
    new CtfCalendarSyncService(List.of(unavailable, available), calendar).syncUpcoming();

    verify(calendar).upsertCtfEvent(event, "CTFtime");
  }

  @Test
  void doesNotImportEventsWithoutStableIdentityOrDates() {
    CtfEventSource source = mock(CtfEventSource.class);
    when(source.providerName()).thenReturn("CTFtime");
    when(source.fetchUpcoming()).thenReturn(List.of(
        new CtfEventSource.ImportedEvent("", "No ID", Instant.now(), Instant.now(), "https://example.org", ""),
        new CtfEventSource.ImportedEvent("ctftime:124", "No start", null, null, "https://example.org", ""),
        new CtfEventSource.ImportedEvent("ctftime:125", "Unsafe URL", Instant.now(), null, "javascript:alert(1)", "")));
    SecurityCalendarService calendar = mock(SecurityCalendarService.class);

    new CtfCalendarSyncService(List.of(source), calendar).syncUpcoming();

    verifyNoInteractions(calendar);
  }
}
