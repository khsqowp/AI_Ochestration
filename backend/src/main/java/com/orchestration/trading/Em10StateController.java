package com.orchestration.trading;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/trading/em10")
public class Em10StateController {
  private final Path statePath;
  private final ObjectMapper objectMapper;

  Em10StateController(
      @Value("${app.trading.em10-state-path:/workspace/trading-state-em10/em10_state.json}") String statePath,
      ObjectMapper objectMapper) {
    this.statePath = Path.of(statePath);
    this.objectMapper = objectMapper;
  }

  @GetMapping("/state")
  public Em10State state() throws IOException {
    if (!Files.exists(statePath)) return Em10State.empty();
    return objectMapper.readValue(Files.readString(statePath), Em10State.class);
  }
}
