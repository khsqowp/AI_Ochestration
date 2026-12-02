package com.orchestration.files;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface FileIntakeRepository extends JpaRepository<FileIntakeJob, UUID> {
  boolean existsBySourcePath(String sourcePath);
  @Query("select f.sourcePath from FileIntakeJob f where f.sourcePath in :sourcePaths")
  List<String> findExistingSourcePaths(@Param("sourcePaths") Collection<String> sourcePaths);
  List<FileIntakeJob> findTop20ByOrderByDiscoveredAtDesc();
}

