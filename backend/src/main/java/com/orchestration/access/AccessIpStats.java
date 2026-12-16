package com.orchestration.access;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "access_ip_stats")
public class AccessIpStats {
  @Id @Column(length = 45, nullable = false) private String ip;
  @Column(nullable = false) private long hits;
  @Column(name = "session_hits", nullable = false) private long sessionHits;
  @Column(name = "last_seen", nullable = false) private Instant lastSeen;

  protected AccessIpStats() {}

  public AccessIpStats(String ip, long hits, long sessionHits, Instant lastSeen) {
    this.ip = ip;
    this.hits = hits;
    this.sessionHits = sessionHits;
    this.lastSeen = lastSeen;
  }

  public String getIp() { return ip; }
  public void setIp(String ip) { this.ip = ip; }
  public long getHits() { return hits; }
  public void setHits(long hits) { this.hits = hits; }
  public long getSessionHits() { return sessionHits; }
  public void setSessionHits(long sessionHits) { this.sessionHits = sessionHits; }
  public Instant getLastSeen() { return lastSeen; }
  public void setLastSeen(Instant lastSeen) { this.lastSeen = lastSeen; }
}
