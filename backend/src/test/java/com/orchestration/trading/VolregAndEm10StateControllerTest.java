package com.orchestration.trading;

import static org.junit.jupiter.api.Assertions.assertEquals;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

class VolregAndEm10StateControllerTest {
  @Test
  void missingStateFilesReturnEmptyStates() throws Exception {
    Path missing = Path.of(System.getProperty("java.io.tmpdir"), "missing-trading-state", "state.json");
    assertEquals(VolregR1State.empty(), new VolregR1StateController(missing.toString(), new ObjectMapper()).state());
    assertEquals(Em10State.empty(), new Em10StateController(missing.toString(), new ObjectMapper()).state());
  }
}
