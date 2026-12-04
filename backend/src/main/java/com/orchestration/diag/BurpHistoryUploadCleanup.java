package com.orchestration.diag;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
class BurpHistoryUploadCleanup {
  private final BurpHistoryService service;
  BurpHistoryUploadCleanup(BurpHistoryService service) { this.service = service; }

  @Scheduled(cron = "${app.diag.burp-history.upload-cleanup-cron:0 */10 * * * *}", zone = "Asia/Seoul")
  void sweepExpired() { service.cleanupExpiredUploads(); }
}
