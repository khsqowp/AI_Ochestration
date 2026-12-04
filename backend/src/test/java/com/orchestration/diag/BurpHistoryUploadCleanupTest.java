package com.orchestration.diag;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.orchestration.files.FileProperties;
import java.nio.file.*;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BurpHistoryUploadCleanupTest {
  @Autowired BurpHistorySourceRepository sources;
  @Autowired BurpHistoryStorageGuardRepository storageGuards;
  @Autowired BurpHistoryItemRepository items;
  @TempDir Path temp;

  @Test void expiresOldUploadAndRemovesItsChunks() throws Exception {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(BurpHistorySource.uploading("old.xml",3,user));
    ReflectionTestUtils.setField(source,"uploadedAt",Instant.now().minusSeconds(31*60));
    sources.saveAndFlush(source);
    Path dir=temp.resolve("burp-history-uploads").resolve(source.getId().toString());
    Files.createDirectories(dir); Files.write(dir.resolve("chunk-0"),new byte[]{1});
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),null,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));

    service.cleanupExpiredUploads();
    service.finish(source.getId(),99,null);

    BurpHistorySource updated=sources.findById(source.getId()).orElseThrow();
    assertThat(updated.getStatus()).isEqualTo("FAILED");
    assertThat(updated.getErrorMessage()).isEqualTo("업로드 시간 초과로 취소됨");
    assertThat(Files.exists(dir)).isFalse();
  }

  @Test void preservesRecentUpload() {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(BurpHistorySource.uploading("recent.xml",3,user));
    ReflectionTestUtils.setField(source,"uploadedAt",Instant.now().minusSeconds(29*60));
    sources.saveAndFlush(source);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),null,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));

    service.cleanupExpiredUploads();

    assertThat(sources.findById(source.getId()).orElseThrow().getStatus()).isEqualTo("UPLOADING");
  }

  @Test void preservesParsingJobYoungerThanSixHours() {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(new BurpHistorySource("parsing.xml","a".repeat(64),3,user));
    ReflectionTestUtils.setField(source,"uploadedAt",Instant.now().minusSeconds(31*60));
    sources.saveAndFlush(source);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));

    service.cleanupExpiredUploads();

    assertThat(sources.findById(source.getId()).orElseThrow().getStatus()).isEqualTo("PARSING");
  }

  @Test void uploadingReservationCountsAgainstParseCapacity() {
    UUID user=UUID.randomUUID();
    sources.saveAndFlush(BurpHistorySource.uploading("uploading.xml",3,user));
    BurpHistorySource parsing=new BurpHistorySource("parsing.xml","a".repeat(64),3,user);
    sources.saveAndFlush(parsing);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));

    assertThatThrownBy(()->service.requireParseCapacity(user))
        .isInstanceOf(ResponseStatusException.class)
        .extracting(error -> ((ResponseStatusException)error).getStatusCode().value())
        .isEqualTo(429);
  }

  @Test void globalStorageReservationsIncludeUploadsFromDifferentUsers() {
    UUID firstUser=UUID.randomUUID(), secondUser=UUID.randomUUID();
    sources.saveAndFlush(BurpHistorySource.uploading("first.xml",300,firstUser));
    sources.saveAndFlush(BurpHistorySource.uploading("second.xml",500,secondUser));
    storageGuards.saveAndFlush(new BurpHistoryStorageGuard(1));

    assertThat(sources.activeBytesByStatus("UPLOADING")).isEqualTo(800);
    assertThat(storageGuards.findByIdForUpdate(1)).isPresent();
  }

  @Test void deletingUploadRemovesItsChunksAndSourceRecord() throws Exception {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(BurpHistorySource.uploading("delete.xml",1,user));
    Path dir=temp.resolve("burp-history-uploads").resolve(source.getId().toString());
    Files.createDirectories(dir); Files.write(dir.resolve("chunk-0"),new byte[]{1});
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));

    service.deleteSource(source.getId(),user);

    assertThat(sources.findById(source.getId())).isEmpty();
    assertThat(Files.exists(dir)).isFalse();
  }

  @Test void removesOldOrphanBodiesButPreservesReferencedBodies() throws Exception {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(new BurpHistorySource("history.xml","a".repeat(64),1,user));
    source.finish(1); source=sources.saveAndFlush(source);
    String referenced="b".repeat(64), orphan="c".repeat(64);
    items.saveAndFlush(new BurpHistoryItem(source.getId(),user,"key","example.test","GET","https://example.test/","/",false,null,null,null,null,null,null,null,"2026-01-01",referenced,null,1L,null));
    Path root=temp.resolve("burp-history-bodies"); Path referencedPath=root.resolve(referenced.substring(0,2)).resolve(referenced);
    Path orphanPath=root.resolve(orphan.substring(0,2)).resolve(orphan);
    Files.createDirectories(referencedPath.getParent()); Files.createDirectories(orphanPath.getParent());
    Files.write(referencedPath,new byte[]{1}); Files.write(orphanPath,new byte[]{2});
    var old=java.nio.file.attribute.FileTime.from(Instant.now().minusSeconds(48*60*60));
    Files.setLastModifiedTime(referencedPath,old); Files.setLastModifiedTime(orphanPath,old);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));

    service.cleanupOrphanBodies();

    assertThat(Files.exists(referencedPath)).isTrue();
    assertThat(Files.exists(orphanPath)).isFalse();
  }

  @Test void orphanCleanupSkipsWhileParserLifecycleLockIsHeld() throws Exception {
    Path root=temp.resolve("burp-history-bodies"); String orphan="e".repeat(64);
    Path orphanPath=root.resolve(orphan.substring(0,2)).resolve(orphan);
    Files.createDirectories(orphanPath.getParent()); Files.write(orphanPath,new byte[]{1});
    Files.setLastModifiedTime(orphanPath,java.nio.file.attribute.FileTime.from(Instant.now().minusSeconds(48*60*60)));
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));
    java.util.concurrent.locks.ReentrantReadWriteLock lifecycle=(java.util.concurrent.locks.ReentrantReadWriteLock)ReflectionTestUtils.getField(service,"parseLifecycle");
    lifecycle.readLock().lock();
    try { service.cleanupOrphanBodies(); }
    finally { lifecycle.readLock().unlock(); }

    assertThat(Files.exists(orphanPath)).isTrue();
  }

  @Test void expiresStaleParsingJobsSoTheyCannotReserveStorageForever() {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(new BurpHistorySource("stuck.xml","d".repeat(64),10,user));
    ReflectionTestUtils.setField(source,"uploadedAt",Instant.now().minusSeconds(7*60*60));
    sources.saveAndFlush(source);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties(temp.toString(),"",1));
    var acquired=new java.util.concurrent.CountDownLatch(1);
    var release=new java.util.concurrent.CountDownLatch(1);
    Thread parserThread=new Thread(()->{
      var guard=service.lockSourceOperation(source.getId());
      acquired.countDown();
      try { release.await(); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); }
      finally { guard.unlock(); }
    });
    parserThread.start();
    try { assertThat(acquired.await(5,java.util.concurrent.TimeUnit.SECONDS)).isTrue(); }
    catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); throw new AssertionError(interrupted); }
    service.cleanupExpiredUploads();
    assertThat(sources.findById(source.getId()).orElseThrow().getStatus()).isEqualTo("PARSING");
    release.countDown();
    try { parserThread.join(5000); }
    catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); throw new AssertionError(interrupted); }
    service.cleanupExpiredUploads();
    service.finish(source.getId(),99,null);

    BurpHistorySource updated=sources.findById(source.getId()).orElseThrow();
    assertThat(updated.getStatus()).isEqualTo("FAILED");
    assertThat(updated.getErrorMessage()).isEqualTo("파싱 작업 시간 초과로 중단됨");
  }
}
