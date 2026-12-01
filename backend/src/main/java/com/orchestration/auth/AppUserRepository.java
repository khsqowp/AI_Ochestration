package com.orchestration.auth;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;

public interface AppUserRepository extends JpaRepository<AppUser, UUID> {
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select user from AppUser user where user.id = :id")
  Optional<AppUser> findByIdForUpdate(@Param("id") UUID id);
  Optional<AppUser> findByEmail(String email);
  List<AppUser> findAllByOrderByCreatedAtAsc();
  List<AppUser> findAllByRole(Role role);
  long countByRole(Role role);
}
