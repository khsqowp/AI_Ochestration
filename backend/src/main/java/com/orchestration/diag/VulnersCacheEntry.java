package com.orchestration.diag;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "vulners_cache")
class VulnersCacheEntry {
  @Id @Column(name = "cache_key", length = 64) private String cacheKey;
  @Column(name = "response_json", columnDefinition = "MEDIUMTEXT", nullable = false) private String responseJson;
  @Column(name = "fetched_at", nullable = false) private Instant fetchedAt;

  protected VulnersCacheEntry() {}
  VulnersCacheEntry(String cacheKey, String responseJson, Instant fetchedAt) {
    this.cacheKey = cacheKey; this.responseJson = responseJson; this.fetchedAt = fetchedAt;
  }
  String getCacheKey() { return cacheKey; }
  String getResponseJson() { return responseJson; }
  Instant getFetchedAt() { return fetchedAt; }
}
