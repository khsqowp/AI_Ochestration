package com.orchestration.diag;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "burp_history_source")
class BurpHistorySource {
  @Id @Column(columnDefinition = "BINARY(16)") private UUID id;
  @Column(name = "original_filename", nullable = false, length = 255) private String originalFilename;
  @Column(nullable = false, length = 64) private String sha256;
  @Column(name = "size_bytes", nullable = false) private long sizeBytes;
  @Column(nullable = false, length = 20) private String status;
  @Column(name = "item_count", nullable = false) private int itemCount;
  @Column(name = "error_message", length = 500) private String errorMessage;
  @Column(name = "uploaded_by_user_id", nullable = false, columnDefinition = "BINARY(16)") private UUID uploadedByUserId;
  @Column(name = "uploaded_at", nullable = false) private Instant uploadedAt;
  @Column(name = "completed_at") private Instant completedAt;
  protected BurpHistorySource() {}
  BurpHistorySource(String name, String sha256, long size, UUID user) {
    id = UUID.randomUUID(); originalFilename = name; this.sha256 = sha256; sizeBytes = size;
    uploadedByUserId = user; status = "PARSING"; itemCount = 0; uploadedAt = Instant.now();
  }
  static BurpHistorySource uploading(String name, long size, UUID user) {
    BurpHistorySource source = new BurpHistorySource(name, "0".repeat(64), size, user);
    source.status = "UPLOADING";
    return source;
  }
  UUID getId() { return id; }
  String getOriginalFilename() { return originalFilename; }
  long getSizeBytes() { return sizeBytes; }
  String getStatus() { return status; }
  int getItemCount() { return itemCount; }
  String getErrorMessage() { return errorMessage; }
  UUID getUploadedByUserId() { return uploadedByUserId; }
  Instant getUploadedAt() { return uploadedAt; }
  Instant getCompletedAt() { return completedAt; }
  void finish(int count) { status = "DONE"; itemCount = count; completedAt = Instant.now(); }
  void parsing(String hash) { sha256 = hash; status = "PARSING"; }
  void fail(int count, String message) { status = "FAILED"; itemCount = count; errorMessage = message; completedAt = Instant.now(); }
}
