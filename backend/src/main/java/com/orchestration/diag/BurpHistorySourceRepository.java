package com.orchestration.diag;

import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;

interface BurpHistorySourceRepository extends JpaRepository<BurpHistorySource, UUID> {
  List<BurpHistorySource> findByUploadedByUserIdOrderByUploadedAtDesc(UUID userId);
  Optional<BurpHistorySource> findByIdAndUploadedByUserId(UUID id, UUID userId);
  List<BurpHistorySource> findByStatusAndUploadedAtBefore(String status, java.time.Instant before);
}
