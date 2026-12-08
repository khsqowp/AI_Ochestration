package com.orchestration.diag;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Caches Vulners API responses by an arbitrary logical key -- Vulners bills per lookup string
 * (software audit) or per call (reference search), so repeat lookups must not re-spend credits. */
@Service
class VulnersCacheService {
  private final VulnersCacheRepository repository;
  @Autowired VulnersCacheService(VulnersCacheRepository repository) { this.repository = repository; }

  Optional<String> get(String logicalKey, Duration maxAge) {
    return repository.findById(hash(logicalKey))
        .filter(entry -> entry.getFetchedAt().isAfter(Instant.now().minus(maxAge)))
        .map(VulnersCacheEntry::getResponseJson);
  }

  @Transactional
  void put(String logicalKey, String responseJson) {
    repository.save(new VulnersCacheEntry(hash(logicalKey), responseJson, Instant.now()));
  }

  private static String hash(String logicalKey) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(logicalKey.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
}
