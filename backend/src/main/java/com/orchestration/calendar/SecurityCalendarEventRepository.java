package com.orchestration.calendar;

import java.time.LocalDate;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface SecurityCalendarEventRepository extends JpaRepository<SecurityCalendarEvent, java.util.UUID> {
  java.util.Optional<SecurityCalendarEvent> findBySourceKey(String sourceKey);
  List<SecurityCalendarEvent> findByEventDateAndCategory(LocalDate eventDate, SecurityCalendarCategory category);
  @Query("select event from SecurityCalendarEvent event where event.eventDate <= :to and ((event.eventEndDate is null and event.eventDate >= :from) or event.eventEndDate >= :from) order by event.eventDate asc")
  List<SecurityCalendarEvent> findByEventDateBetweenOrderByEventDateAsc(@Param("from") LocalDate from, @Param("to") LocalDate to);
  boolean existsByEventDateAndTitle(LocalDate eventDate, String title);
  /** Recent-story candidates offered to the extraction prompt so it can recognize a follow-up instead of
   * filing a duplicate new entry. */
  List<SecurityCalendarEvent> findByEventDateGreaterThanEqualOrderByEventDateDesc(LocalDate cutoff);
  Page<SecurityCalendarEvent> findAllByOrderByLastUpdatedDateDesc(Pageable pageable);
}
