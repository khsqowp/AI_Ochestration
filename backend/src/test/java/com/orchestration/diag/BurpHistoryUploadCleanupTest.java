package com.orchestration.diag;

import static org.assertj.core.api.Assertions.assertThat;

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

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BurpHistoryUploadCleanupTest {
  @Autowired BurpHistorySourceRepository sources;
  @TempDir Path temp;

  @Test void expiresOldUploadAndRemovesItsChunks() throws Exception {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(BurpHistorySource.uploading("old.xml",3,user));
    ReflectionTestUtils.setField(source,"uploadedAt",Instant.now().minusSeconds(7*60*60));
    sources.saveAndFlush(source);
    Path dir=temp.resolve("burp-history-uploads").resolve(source.getId().toString());
    Files.createDirectories(dir); Files.write(dir.resolve("chunk-0"),new byte[]{1});
    BurpHistoryService service=new BurpHistoryService(sources,null,null,new FileProperties(temp.toString(),"",1));

    service.cleanupExpiredUploads();

    BurpHistorySource updated=sources.findById(source.getId()).orElseThrow();
    assertThat(updated.getStatus()).isEqualTo("FAILED");
    assertThat(updated.getErrorMessage()).isEqualTo("업로드 시간 초과로 취소됨");
    assertThat(Files.exists(dir)).isFalse();
  }
}
