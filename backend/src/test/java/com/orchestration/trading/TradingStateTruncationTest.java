package com.orchestration.trading;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class TradingStateTruncationTest {
  private static final List<StockRotationState.LogEntry> STOCK_LOG =
      java.util.stream.IntStream.range(0, 301).mapToObj(i -> new StockRotationState.LogEntry("" + i, "" + i)).toList();
  private static final List<StockRotationState.EquityPoint> STOCK_EQUITY =
      java.util.stream.IntStream.range(0, 5_001).mapToObj(i -> new StockRotationState.EquityPoint("" + i, i, i, i)).toList();
  private static final List<StockRotationState.PositionPoint> STOCK_POSITION =
      java.util.stream.IntStream.range(0, 2_001).mapToObj(i -> new StockRotationState.PositionPoint("" + i, i, i)).toList();

  @Test
  void collectionsBelowCapsRemainUnchanged() {
    var logs = List.of(new StockRotationState.LogEntry("1", "log"));
    var equity = List.of(new StockRotationState.EquityPoint("1", 1, 1, 1));
    var positions = Map.of("X", List.of(new StockRotationState.PositionPoint("1", 1, 1)));
    var stock = new StockRotationState(Map.of(), 0, 0, 0, 0, 0, 0, 0, List.of(), List.of(), List.of(), List.of(), null, null,
        false, null, logs, equity, List.of(), positions, null, 0, null, null).truncated();
    assertSame(logs, stock.tradeLog()); assertSame(equity, stock.equityHistory()); assertEquals(positions, stock.positionHistory());
    assertSame(positions.get("X"), stock.positionHistory().get("X"));

    var mLogs = List.of(new MomentumRotationState.LogEntry("1", "log"));
    var mEquity = List.of(new MomentumRotationState.EquityPoint("1", 1, 1, 1));
    var mPositions = Map.of("X", List.of(new MomentumRotationState.PositionPoint("1", 1, 1)));
    var momentum = new MomentumRotationState(Map.of(), mLogs, "live", 1, 0, 0, 0, 0, 0, 0, false, null,
        null, null, null, null, mEquity, List.of(), mPositions, null).truncated();
    assertSame(mLogs, momentum.tradeLog());
    assertSame(mEquity, momentum.equityHistory()); assertEquals(mPositions, momentum.positionHistory());
    assertSame(mPositions.get("X"), momentum.positionHistory().get("X"));

    var tLogs = List.of(new TradingState.LogEntry("1", "log"));
    var tEquity = List.of(new TradingState.EquityPoint("1", 1));
    var tPositions = Map.of("X", List.of(new TradingState.PositionPoint("1", 1, 1, 1)));
    var trading = new TradingState(Map.of(), tLogs, 1, 0, 0, 0, 0, null, 0, 0, tEquity, false, tPositions).truncated();
    assertSame(tLogs, trading.tradeLog()); assertSame(tEquity, trading.equityHistory()); assertEquals(tPositions, trading.positionHistory());
    assertSame(tPositions.get("X"), trading.positionHistory().get("X"));

    var cLogs = List.of(new CoinSwing6State.LogEntry("1", "log"));
    var cEquity = List.of(new CoinSwing6State.EquityPoint("1", 1));
    var cPositions = Map.of("X", List.of(new CoinSwing6State.PositionPoint("1", 1, 1)));
    var coin = new CoinSwing6State(Map.of(), cLogs, 1, 2, 3, null, cEquity, List.of(), cPositions).truncated();
    assertSame(cLogs, coin.tradeLog()); assertSame(cEquity, coin.equityHistory()); assertEquals(cPositions, coin.positionHistory());
    assertSame(cPositions.get("X"), coin.positionHistory().get("X"));
  }

  @Test
  void stockRotationKeepsLatestCappedHistoriesAndScalars() {
    var daily = List.of(new StockRotationState.DailyPoint("old", 9));
    var state = new StockRotationState(Map.of(), 1, 2, 3, 4, 5, 6, 7, List.of(), List.of(), List.of(), List.of(), null, null,
        false, null, STOCK_LOG, STOCK_EQUITY, daily, Map.of("X", STOCK_POSITION), null, 0, null, null).truncated();
    assertEquals(300, state.tradeLog().size()); assertEquals("1", state.tradeLog().get(0).ts()); assertEquals("300", state.tradeLog().get(299).ts());
    assertEquals(5_000, state.equityHistory().size()); assertEquals("1", state.equityHistory().get(0).ts());
    assertEquals(2_000, state.positionHistory().get("X").size()); assertEquals("1", state.positionHistory().get("X").get(0).ts());
    assertSame(daily, state.equityHistoryDaily()); assertEquals(7, state.returnPct()); assertEquals(3, state.equity());
    assertEquals(1, new StockRotationState(Map.of(), 0, 0, 0, 0, 0, 0, 0, List.of(), List.of(), List.of(), List.of(), null, null,
        false, null, List.of(), List.of(), daily, Map.of(), null, 0, null, null).truncated().equityHistoryDaily().size());
  }

  @Test
  void momentumRotationTruncatesAndPreservesDailyAndScalars() {
    var logs = java.util.stream.IntStream.range(0, 301).mapToObj(i -> new MomentumRotationState.LogEntry("" + i, "" + i)).toList();
    var equity = java.util.stream.IntStream.range(0, 5_001).mapToObj(i -> new MomentumRotationState.EquityPoint("" + i, i, i, i)).toList();
    var positions = java.util.stream.IntStream.range(0, 2_001).mapToObj(i -> new MomentumRotationState.PositionPoint("" + i, i, i)).toList();
    var daily = List.of(new MomentumRotationState.DailyPoint("old", 8));
    var state = new MomentumRotationState(Map.of(), logs, "live", 123, 0, 0, 0, 0, 0, 0, false, null, null, null, null, null,
        equity, daily, Map.of("X", positions), null).truncated();
    assertEquals(300, state.tradeLog().size()); assertEquals("1", state.tradeLog().get(0).ts()); assertEquals("300", state.tradeLog().get(299).ts());
    assertEquals(5_000, state.equityHistory().size()); assertEquals("1", state.equityHistory().get(0).ts());
    assertEquals(2_000, state.positionHistory().get("X").size()); assertEquals("1", state.positionHistory().get("X").get(0).ts());
    assertSame(daily, state.equityHistoryDaily()); assertEquals(123, state.equityUsdt());
    assertEquals(1, new MomentumRotationState(Map.of(), List.of(), "x", 0, 0, 0, 0, 0, 0, 0, false, null, null, null, null, null,
        List.of(), daily, Map.of(), null).truncated().equityHistoryDaily().size());
  }

  @Test
  void fundingStateTruncatesAndPreservesSmallCollectionsAndScalars() {
    var logs = java.util.stream.IntStream.range(0, 301).mapToObj(i -> new TradingState.LogEntry("" + i, "" + i)).toList();
    var equity = java.util.stream.IntStream.range(0, 5_001).mapToObj(i -> new TradingState.EquityPoint("" + i, i)).toList();
    var positions = java.util.stream.IntStream.range(0, 2_001).mapToObj(i -> new TradingState.PositionPoint("" + i, i, i, i)).toList();
    var state = new TradingState(Map.of(), logs, 17, 0, 0, 0, 0, null, 0, 0, equity, true, Map.of("X", positions)).truncated();
    assertEquals(300, state.tradeLog().size()); assertEquals("1", state.tradeLog().get(0).ts()); assertEquals("300", state.tradeLog().get(299).ts());
    assertEquals(5_000, state.equityHistory().size()); assertEquals("1", state.equityHistory().get(0).ts());
    assertEquals(2_000, state.positionHistory().get("X").size()); assertEquals("1", state.positionHistory().get("X").get(0).ts());
    var small = new TradingState(Map.of(), List.of(), 17, 0, 0, 0, 0, null, 0, 0, List.of(), true, Map.of()).truncated();
    assertEquals(17, small.cumulativeFundingUsdt()); assertEquals(0, small.tradeLog().size());
  }

  @Test
  void coinSwingTruncatesAndPreservesDailyAndScalars() {
    var logs = java.util.stream.IntStream.range(0, 301).mapToObj(i -> new CoinSwing6State.LogEntry("" + i, "" + i)).toList();
    var equity = java.util.stream.IntStream.range(0, 5_001).mapToObj(i -> new CoinSwing6State.EquityPoint("" + i, i)).toList();
    var positions = java.util.stream.IntStream.range(0, 2_001).mapToObj(i -> new CoinSwing6State.PositionPoint("" + i, i, i)).toList();
    var daily = List.of(new CoinSwing6State.DailyPoint("old", 8));
    var state = new CoinSwing6State(Map.of(), logs, 5, 42, 6, null, equity, daily, Map.of("X", positions)).truncated();
    assertEquals(300, state.tradeLog().size()); assertEquals("1", state.tradeLog().get(0).ts()); assertEquals("300", state.tradeLog().get(299).ts());
    assertEquals(5_000, state.equityHistory().size()); assertEquals("1", state.equityHistory().get(0).ts());
    assertEquals(2_000, state.positionHistory().get("X").size()); assertEquals("1", state.positionHistory().get("X").get(0).ts());
    assertSame(daily, state.equityHistoryDaily()); assertEquals(42, state.equityUsdt());
  }

  @Test
  void rotationStateEndpointReturnsCappedPositionHistoryFromFile() throws Exception {
    Path file = Files.createTempFile("rotation-state", ".json");
    StringBuilder json = new StringBuilder("{\"position_history\":{\"X\":[");
    for (int i = 0; i < 10_000; i++) {
      if (i > 0) json.append(',');
      json.append("{\"ts\":\"").append(i).append("\",\"price\":1,\"unrealized_pnl\":0}");
    }
    Files.writeString(file, json.append("]}}").toString());
    var controller = new StockRotationStateController(file.toString(), file.toString(), new ObjectMapper());
    JsonNode response = new ObjectMapper().valueToTree(controller.kr());
    assertEquals(2_000, response.path("positionHistory").path("X").size());
    assertEquals("8000", response.path("positionHistory").path("X").get(0).path("ts").asText());
  }
}
