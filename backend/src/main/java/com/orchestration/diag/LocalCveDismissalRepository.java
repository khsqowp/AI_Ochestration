package com.orchestration.diag;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface LocalCveDismissalRepository extends JpaRepository<LocalCveDismissal, LocalCveDismissalId> {
  @Query("select d.id.vendor, d.id.product, d.dismissedCount from LocalCveDismissal d where d.id.inputKey = :inputKey")
  List<Object[]> findCountsByInputKey(@Param("inputKey") String inputKey);
}
