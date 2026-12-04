package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import com.orchestration.files.FileProperties;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BurpHistoryBodyTextBackfillTest {
  @TempDir Path temp;
  @Autowired BurpHistoryItemRepository items;
  @Autowired BurpHistorySourceRepository sources;
  @Autowired jakarta.persistence.EntityManager entityManager;
  @Autowired jakarta.persistence.EntityManagerFactory entityManagerFactory;

  @Test void fillsMissingTextAndSkipsAlreadyFilledAndBodylessItems() throws Exception {
    UUID user = UUID.randomUUID();
    BurpHistorySource source = sources.saveAndFlush(new BurpHistorySource("backfill.xml", "d".repeat(64), 1, user));
    String requestRef = "a".repeat(64), responseRef = "b".repeat(64);
    writeBlob(requestRef, "request".getBytes()); writeBlob(responseRef, "response".getBytes());
    String unreadableRef = "c".repeat(64); writeBlob(unreadableRef, new byte[] {(byte) 0xc3, 0x28});
    BurpHistoryItem missing = items.saveAndFlush(item(source, user, requestRef, responseRef, null));
    BurpHistoryItem unreadable = items.saveAndFlush(item(source, user, unreadableRef, null, null));
    BurpHistoryItem filled = items.saveAndFlush(item(source, user, requestRef, null, "preserve"));
    BurpHistoryItem bodyless = items.saveAndFlush(item(source, user, null, null, null));
    BurpHistoryService service = new BurpHistoryService(sources,
        org.mockito.Mockito.mock(BurpHistoryStorageGuardRepository.class),
        org.mockito.Mockito.mock(com.orchestration.auth.AppUserRepository.class), items, null,
        new BurpHistorySourceStatusWriter(sources), new FileProperties(temp.toString(), "", 1));

    service.backfillBodyText();

    assertEquals("request\nresponse", items.findById(missing.getId()).orElseThrow().getBodyText());
    assertTrue(items.findById(missing.getId()).orElseThrow().isBodyTextAttempted());
    assertEquals("", items.findById(unreadable.getId()).orElseThrow().getBodyText());
    assertTrue(items.findById(unreadable.getId()).orElseThrow().isBodyTextAttempted());
    assertEquals("preserve", items.findById(filled.getId()).orElseThrow().getBodyText());
    assertEquals(null, items.findById(bodyless.getId()).orElseThrow().getBodyText());
    assertEquals(0, items.countMissingBodyText());
    service.backfillBodyText();
    assertEquals(0, items.countMissingBodyText());
  }

  @Test void batchReloadsByIdAndPersistsAttemptedState() throws Exception {
    UUID user = UUID.randomUUID();
    BurpHistorySource source = sources.saveAndFlush(new BurpHistorySource("batch.xml", "e".repeat(64), 1, user));
    java.util.List<UUID> ids = java.util.stream.IntStream.range(0, 3)
        .mapToObj(i -> items.saveAndFlush(item(source, user, null, null, null)).getId()).toList();
    entityManager.clear();
    org.hibernate.stat.Statistics statistics = entityManagerFactory.unwrap(org.hibernate.SessionFactory.class).getStatistics();
    statistics.setStatisticsEnabled(true);
    statistics.clear();
    BurpHistoryBodyTextBackfillBatch batch = new BurpHistoryBodyTextBackfillBatch(items, entityManager);

    assertEquals(3, batch.save(ids, ref -> ""));
    long preparedStatements = statistics.getPrepareStatementCount();

    assertTrue(ids.stream().allMatch(id -> items.findById(id).orElseThrow().isBodyTextAttempted()));
    assertTrue(preparedStatements <= ids.size() + 1, "expected one ID lookup plus one update per row, got " + preparedStatements);
  }
  private void writeBlob(String ref, byte[] bytes) throws Exception {
    Path path = temp.resolve("burp-history-bodies").resolve(ref.substring(0, 2)).resolve(ref);
    Files.createDirectories(path.getParent()); Files.write(path, bytes);
  }
  private BurpHistoryItem item(BurpHistorySource source, UUID user, String request, String response, String bodyText) {
    return new BurpHistoryItem(source.getId(), user, UUID.randomUUID().toString(), "example.test", "POST", "/", "/", false,
        null, null, null, null, null, null, null, "2026-01-01", request, response, null, null, bodyText);
  }
}
