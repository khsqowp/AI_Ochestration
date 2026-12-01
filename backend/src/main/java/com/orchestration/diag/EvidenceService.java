package com.orchestration.diag;

import com.orchestration.auth.AppUserRepository;
import com.orchestration.files.FileProperties;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class EvidenceService {
  static final long MAX_EVIDENCE_BYTES = 5L * 1024 * 1024;
  static final long MAX_USER_EVIDENCE_BYTES = 100L * 1024 * 1024;
  private final EvidenceRepository repository;
  private final AppUserRepository users;
  private final FileProperties files;
  private final UUID ownerId;
  EvidenceService(EvidenceRepository repository, AppUserRepository users, FileProperties files, @Value("${app.diag.evidence.owner-user-id:}") String ownerId) {
    this.repository = repository; this.users = users; this.files = files;
    this.ownerId = ownerId.isBlank() ? null : UUID.fromString(ownerId);
  }

  @Transactional
  boolean save(InputStream input, String toolType, String filename, long size, String contentType, UUID userId) throws IOException {
    if (size < 0) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST, "파일 크기가 올바르지 않습니다.");
    if (size > MAX_EVIDENCE_BYTES) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "증적 파일은 5 MiB 이하만 저장할 수 있습니다.");
    users.findByIdForUpdate(userId).orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(HttpStatus.UNAUTHORIZED, "인증 사용자를 찾을 수 없습니다."));
    if (!"burp-history".equals(toolType) && !"js-parser".equals(toolType)) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST, "지원하지 않는 toolType입니다.");
    if ("burp-history".equals(toolType) && (ownerId == null || !ownerId.equals(userId))) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.FORBIDDEN);
    filename = filename == null || filename.isBlank() ? "upload" : filename;
    if (filename.length() > 255) filename = filename.substring(filename.length() - 255);
    String ext = safeExtension(filename);
    Path target = Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("diag-evidence").resolve(toolType).resolve("pending" + ext);
    Files.createDirectories(target.getParent());
    Path temp = Files.createTempFile(target.getParent(), ".diag-evidence-", ".upload");
    String hash;
    try {
      MessageDigest digest;
      try { digest = MessageDigest.getInstance("SHA-256"); } catch (NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
      long copied;
      try (OutputStream out = Files.newOutputStream(temp); DigestInputStream in = new DigestInputStream(input, digest)) { copied = copyLimited(in, out); }
      if (copied != size) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST, "전송된 증적 크기가 선언값과 다릅니다.");
      hash = HexFormat.of().formatHex(digest.digest());
      if (repository.existsBySha256AndUploadedByUserIdAndToolType(hash, userId, toolType)) return true;
      if (repository.totalBytesByUserId(userId) + copied > MAX_USER_EVIDENCE_BYTES) {
        throw new org.springframework.web.server.ResponseStatusException(HttpStatus.INSUFFICIENT_STORAGE, "계정별 증적 저장 한도 100 MiB를 초과합니다.");
      }
      boolean duplicate = repository.existsBySha256AndToolType(hash, toolType);
      if (!duplicate) {
        target = target.resolveSibling(hash + ext);
        try {
          Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE);
          temp = null;
        } catch (FileAlreadyExistsException race) {
          /* Another request stored the same content-addressed bytes; remove our redundant temp file. */
          Files.deleteIfExists(temp);
          temp = null;
        }
      }
      repository.save(new EvidenceRecord(hash, toolType, filename, size, contentType, userId));
      return duplicate;
    } finally { if (temp != null) Files.deleteIfExists(temp); }
  }
  private static long copyLimited(InputStream input, OutputStream output) throws IOException {
    byte[] buffer = new byte[64 * 1024];
    long copied = 0;
    int count;
    while ((count = input.read(buffer)) != -1) {
      copied += count;
      if (copied > MAX_EVIDENCE_BYTES) throw new org.springframework.web.server.ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "증적 파일은 5 MiB 이하만 저장할 수 있습니다.");
      output.write(buffer, 0, count);
    }
    return copied;
  }
  private String safeExtension(String filename) {
    if (filename == null) return "";
    String name = Path.of(filename).getFileName().toString(); int dot = name.lastIndexOf('.');
    if (dot < 0 || dot == name.length() - 1) return "";
    String ext = name.substring(dot).toLowerCase(java.util.Locale.ROOT);
    return ext.matches("\\.[a-z0-9]{1,12}") ? ext : "";
  }
}
