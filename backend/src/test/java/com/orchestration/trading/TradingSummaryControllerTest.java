package com.orchestration.trading;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class TradingSummaryControllerTest {
  private final ObjectMapper mapper = new ObjectMapper();

  @Test
  void stockSummaryIsSmallAndMissingStateIsEmpty() throws Exception {
    Path missing = Files.createTempDirectory("stock-summary").resolve("state.json");
    var controller = new StockRotationStateController(missing.toString(), missing.toString(), mapper);
    var mvc = MockMvcBuilders.standaloneSetup(controller).build();
    mvc.perform(get("/api/trading/rotation/kr/summary"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.returnPct").value(0));

    Files.writeString(missing, """
        {"return_pct":2.5,"equity_history":[{"ts":"now"}],"position_history":{"ABC":[]},"trade_log":[{}]}
        """);
    JsonNode json = mapper.valueToTree(controller.krSummary());
    assertEquals(2.5, json.path("returnPct").asDouble());
    assertFalse(json.has("equityHistory"));
    assertFalse(json.has("positionHistory"));
    assertFalse(json.has("tradeLog"));
    Files.writeString(missing, "{\"return_pct\":2.5,\"equity_history\":[{}]}");
    mvc.perform(get("/api/trading/rotation/kr/summary"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.returnPct").value(2.5))
        .andExpect(jsonPath("$.equityHistory").doesNotExist());
  }

  @Test
  void momentumSummaryIsSmallAndMissingStateIsEmpty() throws Exception {
    Path missing = Files.createTempDirectory("momentum-summary").resolve("state.json");
    var binance = new BinanceDisplayService(mapper, (path, params) -> mapper.createObjectNode());
    var controller = new MomentumRotationStateController(missing.toString(), mapper, binance, 144.45);
    var mvc = MockMvcBuilders.standaloneSetup(controller).build();
    mvc.perform(get("/api/trading/momentum-rotation/summary"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.halted").value(false))
        .andExpect(jsonPath("$.positions").isEmpty());

    Files.writeString(missing, """
        {"halted":true,"positions":{"BTC/USDT":{"unrealized_pnl_usdt":3,"leverage":2}},
         "broker":{"equity_usdt":120,"leverage":4,"positions":{}},
         "equity_history":[{}],"position_history":{"BTC/USDT":[{}]},"trade_log":[{}]}
        """);
    JsonNode json = mapper.valueToTree(controller.summary());
    assertEquals(3, json.path("positions").path("BTC/USDT").path("unrealizedPnlUsdt").asDouble());
    assertFalse(json.path("positions").path("BTC/USDT").has("side"));
    assertFalse(json.path("positions").path("BTC/USDT").has("entryPrice"));
    assertEquals(4, json.path("broker").path("leverage").asDouble());
    assertTrue(json.path("halted").asBoolean());
    assertFalse(json.has("equityHistory"));
    assertFalse(json.has("positionHistory"));
    assertFalse(json.has("tradeLog"));
    mvc.perform(get("/api/trading/momentum-rotation/summary"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.halted").value(true))
        .andExpect(jsonPath("$.equityHistory").doesNotExist())
        .andExpect(jsonPath("$.positionHistory").doesNotExist())
        .andExpect(jsonPath("$.tradeLog").doesNotExist());
  }
}
