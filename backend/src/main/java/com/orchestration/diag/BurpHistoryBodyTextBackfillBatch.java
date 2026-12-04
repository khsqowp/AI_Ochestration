package com.orchestration.diag;

import java.util.List;
import java.util.UUID;
import java.util.function.Function;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
class BurpHistoryBodyTextBackfillBatch {
  private final BurpHistoryItemRepository items;
  private final EntityManager entityManager;
  BurpHistoryBodyTextBackfillBatch(BurpHistoryItemRepository items, EntityManager entityManager) { this.items = items; this.entityManager = entityManager; }
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  int save(List<UUID> ids, Function<String, String> readBodyText) {
    if (ids.isEmpty()) return 0;
    List<BurpHistoryItem> batch = items.findAllById(ids);
    for (BurpHistoryItem item : batch) {
      String request = readBodyText.apply(item.getRequestBodyRef());
      String response = readBodyText.apply(item.getResponseBodyRef());
      item.setBodyText(request.isEmpty() ? response : response.isEmpty() ? request : request + "\n" + response);
      item.setBodyTextAttempted(true);
    }
    items.saveAll(batch); items.flush(); if (entityManager != null) entityManager.clear();
    return batch.size();
  }
}
