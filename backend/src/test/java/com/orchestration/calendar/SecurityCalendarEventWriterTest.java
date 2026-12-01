package com.orchestration.calendar;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
@Import(SecurityCalendarEventWriter.class)
class SecurityCalendarEventWriterTest {
  @Autowired private SecurityCalendarEventRepository events;
  @Autowired private SecurityCalendarEventWriter writer;
  @Autowired private PlatformTransactionManager transactions;

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void duplicateInsertRollsBackOnlyItsOwnTransaction() {
    LocalDate date = LocalDate.of(2026, 12, 1);
    events.saveAndFlush(event(date, "duplicate"));

    TransactionTemplate transaction = new TransactionTemplate(transactions);
    transaction.executeWithoutResult(status -> {
      events.save(event(date, "parent-before"));
      try {
        writer.insert(event(date, "duplicate"));
      } catch (DataIntegrityViolationException expectedConflict) {
        // The rejected child transaction must not mark this parent transaction rollback-only.
      }
      events.save(event(date, "parent-after"));
    });

    assertThat(events.findByEventDateBetweenOrderByEventDateAsc(date, date))
        .extracting(SecurityCalendarEvent::getTitle)
        .containsExactlyInAnyOrder("duplicate", "parent-before", "parent-after");
  }

  private SecurityCalendarEvent event(LocalDate date, String title) {
    return new SecurityCalendarEvent(date, SecurityCalendarCategory.EVENT, title, "summary", "source", "https://example.test");
  }
}
