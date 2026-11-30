package com.orchestration.trading;

/** Fields used by the office dashboard stock tiles. */
public record StockRotationSummary(double returnPct) {
  public static StockRotationSummary from(StockRotationState state) {
    return new StockRotationSummary(state.returnPct());
  }

  public static StockRotationSummary empty() {
    return new StockRotationSummary(0);
  }
}
