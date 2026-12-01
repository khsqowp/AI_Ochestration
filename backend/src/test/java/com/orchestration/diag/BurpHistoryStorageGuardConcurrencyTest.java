package com.orchestration.diag;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BurpHistoryStorageGuardConcurrencyTest {
  @Autowired BurpHistoryStorageGuardRepository guards;
  @Autowired PlatformTransactionManager transactionManager;

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void pessimisticGuardLockSerializesConcurrentTransactions() throws Exception {
    new TransactionTemplate(transactionManager).execute(status -> guards.saveAndFlush(new BurpHistoryStorageGuard(1)));
    CountDownLatch firstLocked = new CountDownLatch(1);
    CountDownLatch releaseFirst = new CountDownLatch(1);
    CountDownLatch secondLocked = new CountDownLatch(1);
    TransactionTemplate transaction = new TransactionTemplate(transactionManager);
    transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    ExecutorService executor = Executors.newFixedThreadPool(2);
    try {
      Future<?> first = executor.submit(() -> transaction.execute(status -> {
        guards.findByIdForUpdate(1).orElseThrow();
        firstLocked.countDown();
        await(releaseFirst);
        return null;
      }));
      assertThat(firstLocked.await(5, TimeUnit.SECONDS)).isTrue();

      Future<?> second = executor.submit(() -> transaction.execute(status -> {
        guards.findByIdForUpdate(1).orElseThrow();
        secondLocked.countDown();
        return null;
      }));
      assertThat(secondLocked.await(250, TimeUnit.MILLISECONDS)).isFalse();

      releaseFirst.countDown();
      assertThat(secondLocked.await(5, TimeUnit.SECONDS)).isTrue();
      first.get(5, TimeUnit.SECONDS);
      second.get(5, TimeUnit.SECONDS);
    } finally {
      releaseFirst.countDown();
      executor.shutdownNow();
    }
  }

  private static void await(CountDownLatch latch) {
    try {
      if (!latch.await(5, TimeUnit.SECONDS)) throw new AssertionError("Timed out waiting for the test transaction");
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      throw new AssertionError(interrupted);
    }
  }
}
