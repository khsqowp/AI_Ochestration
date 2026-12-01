package com.orchestration.diag;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "burp_history_storage_guard")
class BurpHistoryStorageGuard {
  @Id
  @Column(name = "guard_id")
  private Integer id;

  protected BurpHistoryStorageGuard() {}
  BurpHistoryStorageGuard(Integer id) { this.id = id; }
}
