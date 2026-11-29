package com.orchestration.diag;

import java.util.concurrent.Executor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

@Configuration
class BurpHistoryExecutionConfig {
  @Bean("burpHistoryExecutor") Executor burpHistoryExecutor() {
    ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor(); executor.setCorePoolSize(1); executor.setMaxPoolSize(2);
    executor.setQueueCapacity(10); executor.setThreadNamePrefix("burp-history-"); executor.initialize(); return executor;
  }
}
