package com.orchestration.diag;

import java.util.UUID;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Service
class BurpHistorySourceStatusWriter {
  private final BurpHistorySourceRepository sources;

  BurpHistorySourceStatusWriter(BurpHistorySourceRepository sources) {
    this.sources = sources;
  }

  @Transactional
  void finishIfParsing(UUID id, int count, String error) {
    sources.findByIdForUpdate(id).ifPresent(source -> {
      if (!"PARSING".equals(source.getStatus())) return;
      if (error == null) source.finish(count);
      else source.fail(count, error.substring(0, Math.min(500, error.length())));
      sources.save(source);
    });
  }

  @Transactional
  String expireIfOld(UUID id, String expectedStatus, Instant cutoff) {
    return sources.findByIdForUpdate(id).filter(source ->
        expectedStatus.equals(source.getStatus()) && source.getUploadedAt().isBefore(cutoff))
        .map(source -> {
          if ("UPLOADING".equals(expectedStatus)) source.fail(0, "업로드 시간 초과로 취소됨");
          else source.fail(source.getItemCount(), "파싱 작업 시간 초과로 중단됨");
          sources.save(source);
          return source.getStatus();
        }).orElse(null);
  }

  @Transactional
  String deleteOwned(UUID id, UUID userId) {
    BurpHistorySource source = sources.findByIdAndUploadedByUserIdForUpdate(id, userId)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    String status = source.getStatus();
    sources.delete(source);
    return status;
  }
}
