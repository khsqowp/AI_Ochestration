package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.HashMap;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class LocalCveDismissalServiceTest {
  @Test void repeatedDismissalsIncrementTheStoredCount() {
    LocalCveDismissalRepository repository = mock(LocalCveDismissalRepository.class);
    var rows = new HashMap<LocalCveDismissalId, LocalCveDismissal>();
    when(repository.findById(any())).thenAnswer(call -> Optional.ofNullable(rows.get(call.getArgument(0))));
    when(repository.save(any())).thenAnswer(call -> {
      LocalCveDismissal row = call.getArgument(0);
      rows.put(row.getId(), row);
      return row;
    });
    var service = new LocalCveDismissalService(repository);

    service.recordDismissal("nginx", "f5", "nginx");
    service.recordDismissal("nginx", "f5", "nginx");

    assertEquals(2, rows.values().iterator().next().getDismissedCount());
  }
}
