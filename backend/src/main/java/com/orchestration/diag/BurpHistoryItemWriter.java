package com.orchestration.diag;

import jakarta.persistence.EntityManager;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
class BurpHistoryItemWriter implements BurpHistoryBatchWriter {
  private final BurpHistoryItemRepository items;
  private final EntityManager entityManager;
  BurpHistoryItemWriter(BurpHistoryItemRepository items, EntityManager entityManager) { this.items = items; this.entityManager = entityManager; }
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void save(List<BurpHistoryItem> batch) { items.saveAll(batch); items.flush(); entityManager.clear(); }
}
