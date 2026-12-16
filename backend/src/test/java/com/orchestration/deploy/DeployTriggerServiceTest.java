package com.orchestration.deploy;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class DeployTriggerServiceTest {

  @TempDir private Path dir;

  @Test
  void trigger_writesTimestampFileUnderConfiguredDirectory() throws IOException {
    DeployTriggerService service = new DeployTriggerService(dir.resolve("deploy-trigger/requested").toString());

    service.trigger();

    Path file = dir.resolve("deploy-trigger/requested");
    assertThat(file).exists();
    assertThat(Files.readString(file)).isNotBlank();
  }

  @Test
  void trigger_overwritesExistingTriggerFile() throws IOException {
    Path file = dir.resolve("deploy-trigger/requested");
    DeployTriggerService service = new DeployTriggerService(file.toString());

    service.trigger();
    String first = Files.readString(file);
    service.trigger();
    String second = Files.readString(file);

    assertThat(second).isNotEqualTo(first);
  }
}
