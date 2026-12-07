package com.orchestration.orders;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class ProductOrderServiceTest {
  @Mock private ProductOrderRepository repository;
  private ProductOrderService service() { return new ProductOrderService(repository); }

  @Test
  void brandNewNameNeverLocksOutEvenAfterManyEmptyLookups() {
    when(repository.findByPersonNameAndPinOrderByPositionAsc("new-person", "0000")).thenReturn(List.of());
    when(repository.existsByPersonName("new-person")).thenReturn(false);
    ProductOrderService service = service();

    for (int i = 0; i < 10; i++) assertThat(service.list("new-person", "0000")).isEmpty();
  }

  @Test
  void sixthWrongPinAgainstExistingNameTriggersLockout() {
    when(repository.findByPersonNameAndPinOrderByPositionAsc("existing-person", "9999")).thenReturn(List.of());
    when(repository.existsByPersonName("existing-person")).thenReturn(true);
    ProductOrderService service = service();

    for (int i = 0; i < 5; i++) assertThat(service.list("existing-person", "9999")).isEmpty();

    assertThatThrownBy(() -> service.list("existing-person", "9999"))
        .isInstanceOf(ResponseStatusException.class)
        .extracting(ex -> ((ResponseStatusException) ex).getStatusCode())
        .isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
  }

  @Test
  void correctPinResetsTheFailureCounter() {
    ProductOrderItem row = new ProductOrderItem("existing-person", "1234", 0);
    when(repository.existsByPersonName("existing-person")).thenReturn(true);
    when(repository.findByPersonNameAndPinOrderByPositionAsc("existing-person", "9999")).thenReturn(List.of());
    when(repository.findByPersonNameAndPinOrderByPositionAsc("existing-person", "1234")).thenReturn(List.of(row));
    ProductOrderService service = service();

    for (int i = 0; i < 3; i++) service.list("existing-person", "9999"); // below the 5-attempt threshold
    assertThat(service.list("existing-person", "1234")).containsExactly(row); // correct pin clears the counter

    for (int i = 0; i < 5; i++) assertThat(service.list("existing-person", "9999")).isEmpty(); // fresh count from 0
    assertThatThrownBy(() -> service.list("existing-person", "9999")).isInstanceOf(ResponseStatusException.class);
  }
}
