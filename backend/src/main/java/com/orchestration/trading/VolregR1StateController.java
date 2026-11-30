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
@RequestMapping("/api/trading/volreg-r1")
public class VolregR1StateController {
  private final Path statePath;
  private final ObjectMapper objectMapper;

  VolregR1StateController(
      @Value("${app.trading.volreg-r1-state-path:/workspace/trading-state-us/volreg_r1_state.json}") String statePath,
      ObjectMapper objectMapper) {
    this.statePath = Path.of(statePath);
    this.objectMapper = objectMapper;
  }

  @GetMapping("/state")
  public VolregR1State state() throws IOException {
    if (!Files.exists(statePath)) return VolregR1State.empty();
    return objectMapper.readValue(Files.readString(statePath), VolregR1State.class);
  }
}
