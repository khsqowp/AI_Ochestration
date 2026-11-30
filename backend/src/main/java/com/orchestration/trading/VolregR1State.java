package com.orchestration.trading;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.Map;

@JsonIgnoreProperties(ignoreUnknown = true)
public record VolregR1State(
    @JsonAlias("regime_state") double regimeState,
    @JsonAlias("regime_state_asof_date") String regimeStateAsofDate,
    @JsonAlias("executed_weights") Map<String, Double> executedWeights,
    @JsonAlias("cash_usd") double cashUsd,
    Map<String, Double> holdings,
    @JsonAlias("nav_usd") double navUsd,
    @JsonAlias("last_signal_date") String lastSignalDate,
    @JsonAlias("last_rebalance_date") String lastRebalanceDate,
    @JsonAlias("pending_target_state") Double pendingTargetState,
    @JsonAlias("spread_history") List<SpreadPoint> spreadHistory,
    @JsonAlias("trade_log") List<Map<String, Object>> tradeLog,
    @JsonAlias("equity_history") List<EquityPoint> equityHistory) {

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record SpreadPoint(String date, @JsonAlias("vix_close") double vixClose,
      double rv20, double spread, double state) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record EquityPoint(String ts, double nav, @JsonAlias("spy_nav") double spyNav) {}

  public static VolregR1State empty() {
    return new VolregR1State(0, null, Map.of(), 0, Map.of(), 0, null, null, null,
        List.of(), List.of(), List.of());
  }
}
