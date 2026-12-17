package com.orchestration.calendar;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class CtfEventSourceTest {
  @Test
  void ctftimeExcludesOverseasOnsiteEvents() {
    assertThat(CtfTimeEventSource.isExcluded(true, "UAE, Dubai", "Open")).isTrue();
  }

  @Test
  void ctftimeKeepsDomesticOnsiteEvents() {
    assertThat(CtfTimeEventSource.isExcluded(true, "Seoul, South Korea", "Open")).isFalse();
  }

  @Test
  void ctftimeExcludesAcademicRestrictionsForOnlineEvents() {
    assertThat(CtfTimeEventSource.isExcluded(false, "", "Academic")).isTrue();
  }

  @Test
  void ctftimeKeepsOpenOnlineEvents() {
    assertThat(CtfTimeEventSource.isExcluded(false, "", "Open")).isFalse();
  }

  @Test
  void ctftimeExcludesInvitationRestrictionsForOnlineEvents() {
    assertThat(CtfTimeEventSource.isExcluded(false, "", "Invitation only")).isTrue();
  }

  @Test
  void ctftimeExcludesPrequalifiedRestrictionsForOnlineEvents() {
    assertThat(CtfTimeEventSource.isExcluded(false, "", "Prequalified")).isTrue();
  }

  @Test
  void ctftimeKeepsIndividualOnlineEvents() {
    assertThat(CtfTimeEventSource.isExcluded(false, "", "Individual")).isFalse();
  }

  @Test
  void ctftimeTimestampParserAcceptsExplicitOffsetsAndUtc() {
    assertThat(CtfTimeEventSource.parseTime("2027-01-01T10:00:00+00:00"))
        .isEqualTo(Instant.parse("2027-01-01T10:00:00Z"));
    assertThat(CtfTimeEventSource.parseTime("2027-01-01T10:00:00Z"))
        .isEqualTo(Instant.parse("2027-01-01T10:00:00Z"));
    assertThat(CtfTimeEventSource.parseTime("not-a-date")).isNull();
  }

  @Test
  void dreamhackParsesApiEvent() throws Exception {
    var item = new ObjectMapper().readTree("""
        {"id":873,"title":"SEGment CTF","organized_by":"성신여자대학교",
         "starts_at":"2026-11-14T09:00:00+09:00","ends_at":"2026-11-14T19:00:00+09:00"}
        """);
    var event = DreamhackCtfEventSource.parseEvent(item);
    assertThat(event).isNotNull();
    assertThat(event.sourceKey()).isEqualTo("dreamhack:873");
    assertThat(event.title()).isEqualTo("SEGment CTF");
    assertThat(event.startsAt()).isEqualTo(Instant.parse("2026-11-14T00:00:00Z"));
    assertThat(event.url()).isEqualTo("https://dreamhack.io/ctf/873");
    assertThat(event.details()).isEqualTo("성신여자대학교");
  }

  @Test
  void dreamhackSkipsRestrictedEvents() throws Exception {
    var item = new ObjectMapper().readTree("""
        {"id":874,"title":"Restricted CTF","starts_at":"2026-11-14T09:00:00+09:00",
         "is_restricted":true}
        """);
    assertThat(DreamhackCtfEventSource.parseEvent(item)).isNull();
  }

  @Test
  void dreamhackSkipsMissingOrInvalidStartsAndFiltersPastEndTimes() throws Exception {
    var json = new ObjectMapper();
    assertThat(DreamhackCtfEventSource.parseEvent(json.readTree("""
        {"id":1,"title":"No start"}
        """))).isNull();
    assertThat(DreamhackCtfEventSource.parseEvent(json.readTree("""
        {"id":2,"title":"Invalid start","starts_at":"not-a-date"}
        """))).isNull();

    var ended = DreamhackCtfEventSource.parseEvent(json.readTree("""
        {"id":3,"title":"Ended","starts_at":"2020-01-01T00:00:00+00:00",
         "ends_at":"2020-01-01T01:00:00+00:00"}
        """));
    assertThat(DreamhackCtfEventSource.isUpcoming(ended, Instant.parse("2020-01-02T00:00:00Z"))).isFalse();
  }
}
