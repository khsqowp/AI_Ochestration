package com.orchestration.diag;

import jakarta.persistence.EntityManager;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
class BurpHistoryItemWriter implements BurpHistoryBatchWriter {
  private final BurpHistoryItemRepository items;
  private final EntityManager entityManager;
  BurpHistoryItemWriter(BurpHistoryItemRepository items, EntityManager entityManager) { this.items = items; this.entityManager = entityManager; }
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void save(List<BurpHistoryItem> batch) {
    if (batch.isEmpty()) return;
    Map<String, BurpHistoryItem> existing = new HashMap<>();
    items.findByUploadedByUserIdAndDedupeKeyIn(batch.get(0).getUploadedByUserId(), batch.stream().map(BurpHistoryItem::getDedupeKey).distinct().toList())
        .forEach(item -> existing.put(item.getDedupeKey(), item));
    List<BurpHistoryItem> merged = new ArrayList<>(batch.size());
    for (BurpHistoryItem item : batch) {
      BurpHistoryItem match = existing.putIfAbsent(item.getDedupeKey(), item);
      if (match == null) merged.add(item);
      else { match.replaceWith(item); merged.add(match); }
    }
    items.saveAll(merged); items.flush(); entityManager.clear();
  }
}
