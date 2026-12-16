package com.orchestration.access;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "access_user_stats")
public class AccessUserStats {
  @Id @Column(name = "user_email", length = 320, nullable = false) private String userEmail;
  @Column(name = "display_name", length = 120) private String displayName;
  @Column(nullable = false) private long hits;
  @Column(name = "last_seen", nullable = false) private Instant lastSeen;

  protected AccessUserStats() {}

  public AccessUserStats(String userEmail, String displayName, long hits, Instant lastSeen) {
    this.userEmail = userEmail;
    this.displayName = displayName;
    this.hits = hits;
    this.lastSeen = lastSeen;
  }

  public String getUserEmail() { return userEmail; }
  public void setUserEmail(String userEmail) { this.userEmail = userEmail; }
  public String getDisplayName() { return displayName; }
  public void setDisplayName(String displayName) { this.displayName = displayName; }
  public long getHits() { return hits; }
  public void setHits(long hits) { this.hits = hits; }
  public Instant getLastSeen() { return lastSeen; }
  public void setLastSeen(Instant lastSeen) { this.lastSeen = lastSeen; }
}
