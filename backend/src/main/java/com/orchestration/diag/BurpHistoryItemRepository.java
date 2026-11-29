package com.orchestration.diag;

import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

interface BurpHistoryItemRepository extends JpaRepository<BurpHistoryItem, UUID>, JpaSpecificationExecutor<BurpHistoryItem> {
  Optional<BurpHistoryItem> findByIdAndUploadedByUserId(UUID id, UUID userId);
  List<BurpHistoryItem> findByUploadedByUserIdAndDedupeKeyIn(UUID userId, Collection<String> dedupeKeys);
}
