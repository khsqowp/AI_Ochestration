package com.orchestration.diag;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BurpHistoryStorageGuardRepository extends JpaRepository<BurpHistoryStorageGuard, Integer> {
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select guard from BurpHistoryStorageGuard guard where guard.id = :id")
  Optional<BurpHistoryStorageGuard> findByIdForUpdate(@Param("id") Integer id);
}
