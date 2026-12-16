package com.orchestration.deploy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/** Drops a timestamp file the host's {@code deploy_trigger_watch.sh} cron job (runs every minute,
 * see scripts/linux/) picks up and acts on by running the existing auto_deploy.sh immediately,
 * instead of waiting for its own 5-minute poll. */
@Service
public class DeployTriggerService {
  private static final Logger log = LoggerFactory.getLogger(DeployTriggerService.class);

  private final Path triggerFile;

  DeployTriggerService(@Value("${app.deploy.trigger-path:/workspace/deploy-trigger/requested}") String triggerPath) {
    this.triggerFile = Path.of(triggerPath);
  }

  public Instant trigger() {
    Instant now = Instant.now();
    try {
      Files.createDirectories(triggerFile.getParent());
      Files.writeString(triggerFile, now.toString(), StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
    } catch (IOException e) {
      log.warn("deploy trigger write failed: {}", e.toString());
      throw new DeployTriggerException("배포 트리거 파일을 쓰지 못했습니다.", e);
    }
    return now;
  }

  public static class DeployTriggerException extends RuntimeException {
    public DeployTriggerException(String message, Throwable cause) { super(message, cause); }
  }
}
