package com.orchestration.access;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "access_total_stats")
public class AccessTotalStats {
  @Id private Byte id = 1;
  @Column(name = "total_hits", nullable = false) private long totalHits;

  protected AccessTotalStats() {}

  public AccessTotalStats(Byte id, long totalHits) {
    this.id = id;
    this.totalHits = totalHits;
  }

  public Byte getId() { return id; }
  public void setId(Byte id) { this.id = id; }
  public long getTotalHits() { return totalHits; }
  public void setTotalHits(long totalHits) { this.totalHits = totalHits; }
}
