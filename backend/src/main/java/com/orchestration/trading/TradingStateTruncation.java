package com.orchestration.trading;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

final class TradingStateTruncation {
  private TradingStateTruncation() {}

  static <T> List<T> tail(List<T> values, int limit) {
    return values == null || values.size() <= limit ? values : List.copyOf(values.subList(values.size() - limit, values.size()));
  }

  static <T> Map<String, List<T>> tails(Map<String, List<T>> values, int limit) {
    return values == null ? null : values.entrySet().stream().collect(Collectors.toMap(
        Map.Entry::getKey, entry -> tail(entry.getValue(), limit)));
  }
}
