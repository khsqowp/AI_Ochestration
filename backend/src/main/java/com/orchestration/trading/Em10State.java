package com.orchestration.trading;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.Map;

@JsonIgnoreProperties(ignoreUnknown = true)
public record Em10State(
    @JsonAlias("nav_usd") double navUsd,
    Map<String, Double> holdings,
    @JsonAlias("equity_history") List<VolregR1State.EquityPoint> equityHistory,
    @JsonAlias("trade_log") List<Map<String, Object>> tradeLog,
    @JsonAlias("last_signal_date") String lastSignalDate,
    @JsonAlias("last_rebalance_date") String lastRebalanceDate) {

  public static Em10State empty() {
    return new Em10State(0, Map.of(), List.of(), List.of(), null, null);
  }
}
