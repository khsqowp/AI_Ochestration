package com.orchestration.updates;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DashboardUpdateService {
  private static final ZoneId CALENDAR_ZONE = ZoneId.of("Asia/Seoul");
  private final DashboardUpdateSeenRepository repository;

  public DashboardUpdateService(DashboardUpdateSeenRepository repository) { this.repository = repository; }

  @Transactional
  public LocalDate lastSeenDate(UUID userId) {
    return repository.findById(userId).map(DashboardUpdateSeen::getLastSeenDate).orElseGet(() -> {
      LocalDate today = LocalDate.now(CALENDAR_ZONE);
      repository.save(new DashboardUpdateSeen(userId, today));
      return today;
    });
  }

  @Transactional
  public void markSeen(UUID userId, LocalDate date) {
    DashboardUpdateSeen seen = repository.findById(userId).orElseGet(() -> new DashboardUpdateSeen(userId, date));
    seen.setLastSeenDate(date);
    repository.save(seen);
  }
}
