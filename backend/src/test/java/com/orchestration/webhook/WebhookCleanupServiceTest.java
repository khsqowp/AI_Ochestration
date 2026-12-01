package com.orchestration.webhook;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
@Import(WebhookCleanupService.class)
class WebhookCleanupServiceTest {
  @Autowired private WebhookCleanupService cleanup;
  @Autowired private WebhookBinRepository bins;
  @Autowired private WebhookRequestRepository requests;

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void sweepDeletesExpiredRequestsAndBinsInARepositoryTransaction() {
    Instant now = Instant.now();
    WebhookBin expired = bins.saveAndFlush(new WebhookBin(now.minusSeconds(900), now.minusSeconds(60)));
    requests.saveAndFlush(new WebhookRequest(expired.getId(), now.minusSeconds(120), "POST", "/", null,
        null, "text/plain", 1L, "{}", "x", false));
    WebhookBin active = bins.saveAndFlush(new WebhookBin(now.minusSeconds(30), now.plusSeconds(3600)));

    cleanup.sweepExpired();

    assertThat(bins.findById(expired.getId())).isEmpty();
    assertThat(requests.countByBinId(expired.getId())).isZero();
    assertThat(bins.findById(active.getId())).isPresent();
  }
}
