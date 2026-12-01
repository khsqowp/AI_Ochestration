package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.orchestration.auth.AppUser;
import com.orchestration.auth.AppUserRepository;
import com.orchestration.auth.Role;
import com.orchestration.files.FileProperties;
import java.io.ByteArrayInputStream;
import java.nio.file.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class EvidenceServiceTest {
  @TempDir Path temp;
  @Test void storesBytesOnceAndReportsDuplicateFromMetadata() throws Exception {
    EvidenceRepository repository = mock(EvidenceRepository.class);
    AppUserRepository users = mock(AppUserRepository.class);
    UUID user = UUID.randomUUID();
    when(users.findByIdForUpdate(user)).thenReturn(java.util.Optional.of(new AppUser("owner@example.test", "Owner", Role.ADMIN)));
    when(repository.existsBySha256AndUploadedByUserIdAndToolType(anyString(), eq(user), eq("js-parser"))).thenReturn(false, true);
    when(repository.existsBySha256AndToolType(anyString(), eq("js-parser"))).thenReturn(false);
    EvidenceService service = new EvidenceService(repository, users, new FileProperties(temp.toString(), "", 1), user.toString());
    byte[] body = "same evidence".getBytes();
    assertFalse(service.save(new ByteArrayInputStream(body), "js-parser", "capture.json", body.length, "application/json", user));
    assertTrue(service.save(new ByteArrayInputStream(body), "js-parser", "capture.json", body.length, "application/json", user));
    try (var paths = Files.walk(temp)) { assertEquals(1, paths.filter(Files::isRegularFile).count()); }
    verify(repository, times(1)).save(any(EvidenceRecord.class));
  }
  @Test void burpHistoryIsRestrictedToConfiguredOwner() throws Exception {
    EvidenceRepository repository = mock(EvidenceRepository.class);
    UUID owner = UUID.randomUUID(); EvidenceService service = new EvidenceService(repository, mock(AppUserRepository.class), new FileProperties(temp.toString(), "", 1), owner.toString());
    assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> service.save(new ByteArrayInputStream(new byte[]{1}), "burp-history", "x", 1, "x", UUID.randomUUID()));
    verifyNoInteractions(repository);
  }

  @Test void identicalEvidenceInDifferentToolsKeepsSeparateMetadataAndFiles() throws Exception {
    EvidenceRepository repository = mock(EvidenceRepository.class);
    AppUserRepository users = mock(AppUserRepository.class);
    UUID user = UUID.randomUUID();
    when(users.findByIdForUpdate(user)).thenReturn(java.util.Optional.of(new AppUser("owner@example.test", "Owner", Role.ADMIN)));
    when(repository.existsBySha256AndUploadedByUserIdAndToolType(anyString(), eq(user), anyString())).thenReturn(false);
    when(repository.existsBySha256AndToolType(anyString(), anyString())).thenReturn(false);
    when(repository.totalBytesByUserId(user)).thenReturn(0L);
    EvidenceService service = new EvidenceService(repository, users, new FileProperties(temp.toString(), "", 1), user.toString());
    byte[] body = "same bytes, separate tools".getBytes();

    assertFalse(service.save(new ByteArrayInputStream(body), "js-parser", "capture.json", body.length, "application/json", user));
    assertFalse(service.save(new ByteArrayInputStream(body), "burp-history", "capture.json", body.length, "application/json", user));

    verify(repository, times(2)).save(any(EvidenceRecord.class));
    assertTrue(Files.exists(temp.resolve("diag-evidence/js-parser")));
    assertTrue(Files.exists(temp.resolve("diag-evidence/burp-history")));
  }

  @Test void rejectsEvidenceThatExceedsPerUserStorageQuota() throws Exception {
    EvidenceRepository repository = mock(EvidenceRepository.class);
    AppUserRepository users = mock(AppUserRepository.class);
    UUID user = UUID.randomUUID();
    when(users.findByIdForUpdate(user)).thenReturn(java.util.Optional.of(new AppUser("owner@example.test", "Owner", Role.ADMIN)));
    when(repository.totalBytesByUserId(user)).thenReturn(EvidenceService.MAX_USER_EVIDENCE_BYTES);
    EvidenceService service = new EvidenceService(repository, users, new FileProperties(temp.toString(), "", 1), "");
    var error = assertThrows(org.springframework.web.server.ResponseStatusException.class,
        () -> service.save(new ByteArrayInputStream(new byte[]{1}), "js-parser", "capture.js", 1, "text/plain", user));
    assertEquals(507, error.getStatusCode().value());
    verify(repository, never()).save(any());
    try (var paths = Files.walk(temp)) { assertEquals(0, paths.filter(Files::isRegularFile).count()); }
  }

  @Test void rejectsSingleEvidenceAboveFileSizeLimitBeforeCreatingTemporaryFiles() throws Exception {
    EvidenceRepository repository = mock(EvidenceRepository.class);
    EvidenceService service = new EvidenceService(repository, mock(AppUserRepository.class), new FileProperties(temp.toString(), "", 1), "");
    var error = assertThrows(org.springframework.web.server.ResponseStatusException.class,
        () -> service.save(new ByteArrayInputStream(new byte[0]), "js-parser", "capture.js", EvidenceService.MAX_EVIDENCE_BYTES+1, "text/plain", UUID.randomUUID()));
    assertEquals(413, error.getStatusCode().value());
    verifyNoInteractions(repository);
    try (var paths = Files.walk(temp)) { assertEquals(0, paths.filter(Files::isRegularFile).count()); }
  }
}
