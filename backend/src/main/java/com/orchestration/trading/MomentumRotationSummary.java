package com.orchestration.trading;

import java.util.Map;
import java.util.stream.Collectors;

/** Fields used by the office dashboard momentum tile. */
public record MomentumRotationSummary(
    Map<String, Position> positions,
    boolean halted,
    Double marginBalance,
    Broker broker) {

  public record Position(double unrealizedPnlUsdt, double leverage) {
    static Position from(MomentumRotationState.Position position) {
      return new Position(position.unrealizedPnlUsdt(), position.leverage());
    }
  }

  public record Broker(double equityUsdt, double leverage, Map<String, Position> positions) {}

  public static MomentumRotationSummary from(MomentumRotationState state, Double marginBalance) {
    MomentumRotationState.Broker source = state.broker();
    Broker broker = source == null ? null : new Broker(source.equityUsdt(), source.leverage(), positions(source.positions()));
    return new MomentumRotationSummary(positions(state.positions()), state.halted(), marginBalance, broker);
  }

  private static Map<String, Position> positions(Map<String, MomentumRotationState.Position> positions) {
    return positions == null ? Map.of() : positions.entrySet().stream()
        .collect(Collectors.toMap(Map.Entry::getKey, entry -> Position.from(entry.getValue())));
  }

  public static MomentumRotationSummary empty() {
    return new MomentumRotationSummary(Map.of(), false, null, null);
  }
}
