package com.orchestration.updates;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "dashboard_update_seen")
public class DashboardUpdateSeen {
  @Id private UUID userId;
  @Column(nullable = false) private LocalDate lastSeenDate;

  protected DashboardUpdateSeen() {}
  DashboardUpdateSeen(UUID userId, LocalDate lastSeenDate) { this.userId = userId; this.lastSeenDate = lastSeenDate; }

  public UUID getUserId() { return userId; }
  public LocalDate getLastSeenDate() { return lastSeenDate; }
  public void setLastSeenDate(LocalDate lastSeenDate) { this.lastSeenDate = lastSeenDate; }
}
