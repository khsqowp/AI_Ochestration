package com.orchestration.updates;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class DashboardUpdateServiceTest {
  @Mock private DashboardUpdateSeenRepository repository;

  private DashboardUpdateService service() { return new DashboardUpdateService(repository); }

  @Test
  void lastSeenDate_createsTodayForUserWithoutRecord() {
    UUID userId = UUID.randomUUID();
    when(repository.findById(userId)).thenReturn(Optional.empty());
    LocalDate today = LocalDate.now(ZoneId.of("Asia/Seoul"));

    assertThat(service().lastSeenDate(userId)).isEqualTo(today);
    ArgumentCaptor<DashboardUpdateSeen> captor = ArgumentCaptor.forClass(DashboardUpdateSeen.class);
    verify(repository).save(captor.capture());
    assertThat(captor.getValue().getUserId()).isEqualTo(userId);
    assertThat(captor.getValue().getLastSeenDate()).isEqualTo(today);
  }

  @Test
  void lastSeenDate_returnsStoredDate() {
    UUID userId = UUID.randomUUID();
    LocalDate storedDate = LocalDate.of(2026, 11, 30);
    when(repository.findById(userId)).thenReturn(Optional.of(new DashboardUpdateSeen(userId, storedDate)));

    assertThat(service().lastSeenDate(userId)).isEqualTo(storedDate);
  }

  @Test
  void markSeen_upsertsDate() {
    UUID userId = UUID.randomUUID();
    LocalDate date = LocalDate.of(2026, 12, 2);
    when(repository.findById(userId)).thenReturn(Optional.empty());

    service().markSeen(userId, date);

    ArgumentCaptor<DashboardUpdateSeen> captor = ArgumentCaptor.forClass(DashboardUpdateSeen.class);
    verify(repository).save(captor.capture());
    assertThat(captor.getValue().getUserId()).isEqualTo(userId);
    assertThat(captor.getValue().getLastSeenDate()).isEqualTo(date);
  }

  @Test
  void markSeen_updatesExistingRecord() {
    UUID userId = UUID.randomUUID();
    LocalDate date = LocalDate.of(2026, 12, 2);
    DashboardUpdateSeen existing = new DashboardUpdateSeen(userId, LocalDate.of(2026, 11, 30));
    when(repository.findById(userId)).thenReturn(Optional.of(existing));

    service().markSeen(userId, date);

    verify(repository).save(existing);
    assertThat(existing.getLastSeenDate()).isEqualTo(date);
  }
}
