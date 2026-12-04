package com.orchestration.diag;

import java.util.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BurpHistoryItemRepository extends JpaRepository<BurpHistoryItem, UUID>, JpaSpecificationExecutor<BurpHistoryItem> {
  @Query("select i from BurpHistoryItem i where (i.bodyText is null or i.bodyText = '') and (i.requestBodyRef is not null or i.responseBodyRef is not null)")
  Page<BurpHistoryItem> findMissingBodyText(Pageable pageable);
  @Query("select count(i) from BurpHistoryItem i where (i.bodyText is null or i.bodyText = '') and (i.requestBodyRef is not null or i.responseBodyRef is not null)")
  long countMissingBodyText();
  Optional<BurpHistoryItem> findByIdAndUploadedByUserId(UUID id, UUID userId);
  List<BurpHistoryItem> findByUploadedByUserIdAndDedupeKeyIn(UUID userId, Collection<String> dedupeKeys);
  @Query(value = "SELECT id FROM burp_history_item WHERE uploaded_by_user_id = UUID_TO_BIN(:user) AND MATCH(body_text) AGAINST (CONCAT('\"', :query, '\"') IN BOOLEAN MODE)", nativeQuery = true)
  List<byte[]> findIdsByBodyText(@Param("user") String user, @Param("query") String query);
  @Query("select count(item) from BurpHistoryItem item where item.requestBodyRef = :hash or item.responseBodyRef = :hash")
  long countBodyReferences(@Param("hash") String hash);
}
