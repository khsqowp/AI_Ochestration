package com.orchestration.diag;

import java.util.HashMap;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class LocalCveDismissalService {
  private final LocalCveDismissalRepository repository;
  LocalCveDismissalService(LocalCveDismissalRepository repository) { this.repository = repository; }

  @Transactional
  void recordDismissal(String inputKey, String vendor, String product) {
    var id = new LocalCveDismissalId(inputKey, vendor, product);
    int count = repository.findById(id).map(LocalCveDismissal::getDismissedCount).orElse(0) + 1;
    repository.save(new LocalCveDismissal(inputKey, vendor, product, count));
  }

  Map<String, Integer> countsFor(String inputKey) {
    Map<String, Integer> counts = new HashMap<>();
    for (Object[] row : repository.findCountsByInputKey(inputKey)) {
      counts.put(row[0] + "\u0000" + row[1], ((Number) row[2]).intValue());
    }
    return counts;
  }
}
