package com.orchestration.orders;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ProductOrderService {
  private static final List<String> UNITS = List.of("EA", "BOX");
  private static final int MAX_PIN_ATTEMPTS = 5;
  private static final Duration PIN_ATTEMPT_WINDOW = Duration.ofMinutes(10);
  private static final Duration PIN_LOCKOUT_DURATION = Duration.ofMinutes(15);

  private final ProductOrderRepository repository;
  /** In-memory only (cleared on restart) -- this guards a 4-digit PIN lookup on a small personal order
   * board, not a real auth system, so a DB-backed table would be over-engineering. */
  private final Map<String, PinAttemptState> pinAttempts = new ConcurrentHashMap<>();

  ProductOrderService(ProductOrderRepository repository) { this.repository = repository; }

  public List<ProductOrderItem> list(String personName, String pin) {
    String name = normName(personName);
    String code = normPin(pin);
    checkNotLockedOut(name);
    List<ProductOrderItem> rows = repository.findByPersonNameAndPinOrderByPositionAsc(name, code);
    if (rows.isEmpty() && repository.existsByPersonName(name)) recordFailedPinAttempt(name);
    else pinAttempts.remove(name);
    return rows;
  }

  private void checkNotLockedOut(String name) {
    PinAttemptState state = pinAttempts.get(name);
    if (state != null && state.lockedUntil != null && Instant.now().isBefore(state.lockedUntil))
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "PIN 확인 시도가 너무 많습니다. 잠시 후 다시 시도하세요.");
  }

  private void recordFailedPinAttempt(String name) {
    Instant now = Instant.now();
    pinAttempts.compute(name, (k, state) -> {
      if (state == null || now.isAfter(state.windowStart.plus(PIN_ATTEMPT_WINDOW))) {
        state = new PinAttemptState(now);
      }
      state.count++;
      if (state.count >= MAX_PIN_ATTEMPTS) state.lockedUntil = now.plus(PIN_LOCKOUT_DURATION);
      return state;
    });
  }

  private static final class PinAttemptState {
    final Instant windowStart;
    int count;
    Instant lockedUntil;
    PinAttemptState(Instant windowStart) { this.windowStart = windowStart; }
  }

  /** Replace the whole list for one person. Existing rows are reused slot-by-slot so the two "bought"
   * flags set from the dashboard survive an edit that keeps row order. */
  @Transactional
  public List<ProductOrderItem> replace(String personName, String pin, List<ItemInput> items) {
    String name = normName(personName);
    String code = normPin(pin);
    if (items.size() > 40) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "항목이 너무 많습니다.");

    List<ProductOrderItem> existing = repository.findByPersonNameAndPinOrderByPositionAsc(name, code);
    if (items.isEmpty()) { // 전체 삭제 = 주문 취소
      repository.deleteAll(existing);
      return List.of();
    }

    // Match by id so a bought row keeps its bought flags even if row order shifts.
    Map<UUID, ProductOrderItem> byId = new LinkedHashMap<>();
    for (ProductOrderItem row : existing) byId.put(row.getId(), row);

    List<ProductOrderItem> result = new ArrayList<>();
    for (int i = 0; i < items.size(); i++) {
      ItemInput in = items.get(i);
      ProductOrderItem row = null;
      if (in.id() != null && !in.id().isBlank()) {
        try { row = byId.remove(UUID.fromString(in.id())); } catch (IllegalArgumentException ignored) { /* new row */ }
      }
      if (row == null) row = new ProductOrderItem(name, code, i);
      row.setPosition(i);
      row.apply(reqText(in.product(), "제품", 80), clampQty(in.qty()), unit(in.unit()),
          optText(in.altProduct(), 80), in.altQty() == null ? null : clampQty(in.altQty()), unit(in.altUnit()));
      result.add(repository.save(row));
    }
    if (!byId.isEmpty()) repository.deleteAll(byId.values());
    return result;
  }

  public List<ProductOrderItem> all() {
    return repository.findAllByOrderByPersonNameAscPinAscPositionAsc();
  }

  public ProductOrderItem setBought(UUID id, Boolean primary, Boolean alt) {
    ProductOrderItem row = repository.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    if (primary != null) row.setBoughtPrimary(primary);
    if (alt != null) row.setBoughtAlt(alt);
    return repository.save(row);
  }

  private static String normName(String raw) {
    String v = raw == null ? "" : raw.trim();
    if (v.isEmpty() || v.length() > 40) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이름을 확인하세요.");
    return v;
  }

  private static String normPin(String raw) {
    String v = raw == null ? "" : raw.trim();
    if (!v.matches("\\d{4}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "숫자 4자리를 입력하세요.");
    return v;
  }

  private static String reqText(String raw, String label, int max) {
    String v = raw == null ? "" : raw.trim();
    if (v.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + "을(를) 입력하세요.");
    return v.length() > max ? v.substring(0, max) : v;
  }

  private static String optText(String raw, int max) {
    String v = raw == null ? "" : raw.trim();
    if (v.isEmpty()) return null;
    return v.length() > max ? v.substring(0, max) : v;
  }

  private static int clampQty(Integer q) {
    int v = q == null ? 1 : q;
    return Math.max(1, Math.min(999, v));
  }

  private static String unit(String raw) {
    String v = raw == null ? "EA" : raw.trim().toUpperCase();
    return UNITS.contains(v) ? v : "EA";
  }

  public record ItemInput(String id, String product, Integer qty, String unit, String altProduct, Integer altQty, String altUnit) {}
}
