package com.orchestration.diag;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.UUID;

interface EvidenceRepository extends JpaRepository<EvidenceRecord, UUID> {
  boolean existsBySha256(String sha256);
  boolean existsBySha256AndUploadedByUserIdAndToolType(String sha256, UUID userId, String toolType);
  boolean existsBySha256AndToolType(String sha256, String toolType);
  @Query("select coalesce(sum(e.sizeBytes), 0) from EvidenceRecord e where e.uploadedByUserId = :userId")
  long totalBytesByUserId(@Param("userId") UUID userId);
}
