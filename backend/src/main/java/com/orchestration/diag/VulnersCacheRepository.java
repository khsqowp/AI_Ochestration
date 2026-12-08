package com.orchestration.diag;

import org.springframework.data.jpa.repository.JpaRepository;

interface VulnersCacheRepository extends JpaRepository<VulnersCacheEntry, String> {}
