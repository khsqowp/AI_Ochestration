package com.orchestration.access;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.transaction.annotation.Transactional;

interface AccessEventRepository extends JpaRepository<AccessEvent, UUID> {
  List<AccessEvent> findAllByOrderByTsDesc(Pageable pageable);

  List<AccessEvent> findByUserEmailOrderByTsDesc(String userEmail, Pageable pageable);

  long countByTsAfter(Instant since);

  List<AccessEvent> findTop5000ByOrderByTsAsc();

  @Query(value = "SELECT data_length + index_length FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'access_event'", nativeQuery = true)
  Long tableSizeBytes();

  @Query("select distinct e.ip from AccessEvent e where e.ip not in (select l.ip from IpLocation l)")
  List<String> findIpsWithoutLocation();

}

interface AccessIpStatsRepository extends JpaRepository<AccessIpStats, String> {
  @Modifying
  @Transactional
  @Query(value = "INSERT INTO access_ip_stats (ip, hits, session_hits, last_seen) VALUES (:ip, 1, :sessionHit, :ts) "
      + "ON DUPLICATE KEY UPDATE hits = hits + 1, session_hits = session_hits + :sessionHit, last_seen = GREATEST(last_seen, :ts)", nativeQuery = true)
  void upsert(@Param("ip") String ip, @Param("sessionHit") int sessionHit, @Param("ts") Instant ts);

  @Modifying
  @Transactional
  @Query(value = "UPDATE access_ip_stats SET hits = hits - :hits, session_hits = session_hits - :sessionHits WHERE ip = :ip", nativeQuery = true)
  void decrement(@Param("ip") String ip, @Param("hits") long hits, @Param("sessionHits") long sessionHits);

  @Modifying
  @Transactional
  @Query(value = "DELETE FROM access_ip_stats WHERE hits <= 0", nativeQuery = true)
  void deleteExhausted();
}

interface AccessUserStatsRepository extends JpaRepository<AccessUserStats, String> {
  @Modifying
  @Transactional
  @Query(value = "INSERT INTO access_user_stats (user_email, display_name, hits, last_seen) VALUES (:email, :displayName, 1, :ts) "
      + "ON DUPLICATE KEY UPDATE hits = hits + 1, display_name = :displayName, last_seen = GREATEST(last_seen, :ts)", nativeQuery = true)
  void upsert(@Param("email") String email, @Param("displayName") String displayName, @Param("ts") Instant ts);

  @Modifying
  @Transactional
  @Query(value = "UPDATE access_user_stats SET hits = hits - :hits WHERE user_email = :email", nativeQuery = true)
  void decrement(@Param("email") String email, @Param("hits") long hits);

  @Modifying
  @Transactional
  @Query(value = "DELETE FROM access_user_stats WHERE hits <= 0", nativeQuery = true)
  void deleteExhausted();
}

interface AccessTotalStatsRepository extends JpaRepository<AccessTotalStats, Byte> {
  @Modifying
  @Transactional
  @Query(value = "INSERT INTO access_total_stats (id, total_hits) VALUES (1, 1) ON DUPLICATE KEY UPDATE total_hits = total_hits + 1", nativeQuery = true)
  void increment();
}

interface IpLocationRepository extends JpaRepository<IpLocation, String> {
  @Query("select l from IpLocation l where l.ip = :ip")
  IpLocation get(@Param("ip") String ip);
}
