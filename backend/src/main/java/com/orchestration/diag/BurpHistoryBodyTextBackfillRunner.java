package com.orchestration.diag;

import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

@Component
class BurpHistoryBodyTextBackfillRunner {
  private final BurpHistoryService service;
  BurpHistoryBodyTextBackfillRunner(BurpHistoryService service) { this.service = service; }
  @EventListener(ApplicationReadyEvent.class)
  @Async("burpHistoryExecutor")
  void onReady() { service.backfillBodyText(); }
}
