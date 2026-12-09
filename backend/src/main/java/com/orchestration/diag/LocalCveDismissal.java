package com.orchestration.diag;

import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "local_cve_dismissal")
class LocalCveDismissal {
  @EmbeddedId private LocalCveDismissalId id;
  private int dismissedCount;

  protected LocalCveDismissal() {}
  LocalCveDismissal(String inputKey, String vendor, String product, int dismissedCount) {
    this.id = new LocalCveDismissalId(inputKey, vendor, product); this.dismissedCount = dismissedCount;
  }
  LocalCveDismissalId getId() { return id; }
  int getDismissedCount() { return dismissedCount; }
}
