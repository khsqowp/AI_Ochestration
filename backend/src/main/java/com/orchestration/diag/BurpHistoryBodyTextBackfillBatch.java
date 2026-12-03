package com.orchestration.diag;

import java.util.List;
import java.util.function.Function;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
class BurpHistoryBodyTextBackfillBatch {
  private final BurpHistoryItemRepository items;
  BurpHistoryBodyTextBackfillBatch(BurpHistoryItemRepository items) { this.items = items; }
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  int save(List<BurpHistoryItem> batch, Function<String, String> readBodyText) {
    for (BurpHistoryItem item : batch) {
      String request = readBodyText.apply(item.getRequestBodyRef());
      String response = readBodyText.apply(item.getResponseBodyRef());
      item.setBodyText(request.isEmpty() ? response : response.isEmpty() ? request : request + "\n" + response);
    }
    items.saveAll(batch);
    return batch.size();
  }
}
