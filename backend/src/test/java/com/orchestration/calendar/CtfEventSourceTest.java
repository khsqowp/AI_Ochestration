package com.orchestration.calendar;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class CtfEventSourceTest {
  @Test
  void ctftimeTimestampParserAcceptsExplicitOffsetsAndUtc() {
    assertThat(CtfTimeEventSource.parseTime("2027-01-01T10:00:00+00:00"))
        .isEqualTo(Instant.parse("2027-01-01T10:00:00Z"));
    assertThat(CtfTimeEventSource.parseTime("2027-01-01T10:00:00Z"))
        .isEqualTo(Instant.parse("2027-01-01T10:00:00Z"));
    assertThat(CtfTimeEventSource.parseTime("not-a-date")).isNull();
  }

  @Test
  void dreamhackEventIsIgnoredWithoutAnExplicitStartDate() {
    assertThat(DreamhackCtfEventSource.parseEvent("/ctf/123", "Example CTF", "<html>날짜 미정</html>")).isNull();
  }

  @Test
  void dreamhackEventParsesExplicitDatesAndUsesKoreanTimeWhenOffsetIsMissing() {
    var event = DreamhackCtfEventSource.parseEvent("/ctf/123", "Example CTF",
        "<script type='application/ld+json'>{\"startDate\":\"2027-01-02T09:00:00\",\"endDate\":\"2027-01-02T17:00:00\"}</script>");

    assertThat(event).isNotNull();
    assertThat(event.sourceKey()).isEqualTo("dreamhack:/ctf/123");
    assertThat(event.startsAt()).isEqualTo(Instant.parse("2027-01-02T00:00:00Z"));
    assertThat(event.endsAt()).isEqualTo(Instant.parse("2027-01-02T08:00:00Z"));
    assertThat(event.url()).isEqualTo("https://dreamhack.io/ctf/123");
  }

  @Test
  void dreamhackDateOnlyEndIsInclusiveForTheWholeDay() {
    var event = DreamhackCtfEventSource.parseEvent("/ctf/124", "All-day CTF",
        "<script>{\"start_date\":\"2027-01-02\",\"end_date\":\"2027-01-03\"}</script>");
    assertThat(event).isNotNull();
    assertThat(event.endsAt()).isEqualTo(Instant.parse("2027-01-03T14:59:59.999999999Z"));
  }
}
