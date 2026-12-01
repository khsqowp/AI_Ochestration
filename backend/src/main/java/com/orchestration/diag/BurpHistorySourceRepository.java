package com.orchestration.diag;

import java.util.*;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BurpHistorySourceRepository extends JpaRepository<BurpHistorySource, UUID> {
  List<BurpHistorySource> findByUploadedByUserIdOrderByUploadedAtDesc(UUID userId);
  Optional<BurpHistorySource> findByIdAndUploadedByUserId(UUID id, UUID userId);
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select source from BurpHistorySource source where source.id = :id")
  Optional<BurpHistorySource> findByIdForUpdate(@Param("id") UUID id);
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select source from BurpHistorySource source where source.id = :id and source.uploadedByUserId = :userId")
  Optional<BurpHistorySource> findByIdAndUploadedByUserIdForUpdate(@Param("id") UUID id, @Param("userId") UUID userId);
  long countByUploadedByUserIdAndStatus(UUID userId, String status);
  @Query("select coalesce(sum(source.sizeBytes), 0) from BurpHistorySource source where source.status = :status")
  long activeBytesByStatus(@Param("status") String status);
  long countByStatus(String status);
  long countByStatusAndUploadedAtAfter(String status, java.time.Instant after);
  List<BurpHistorySource> findByStatusAndUploadedAtBefore(String status, java.time.Instant before);
}
