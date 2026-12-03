package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.assertEquals;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class BurpHistoryBodyStoreTest {
  @Test void decodesValidUtf8AndLimitsCharacters() {
    assertEquals("요청 body", BurpHistoryBodyStore.decodeText("요청 body".getBytes(StandardCharsets.UTF_8)));
    String longText = "a".repeat(BurpHistoryBodyStore.TEXT_LIMIT + 1);
    assertEquals("a".repeat(BurpHistoryBodyStore.TEXT_LIMIT), BurpHistoryBodyStore.decodeText(longText.getBytes(StandardCharsets.UTF_8)));
  }
  @Test void rejectsTheWholeBodyWhenUtf8IsMalformed() {
    assertEquals("", BurpHistoryBodyStore.decodeText(new byte[] {'a', (byte) 0xc3, 0x28}));
  }
}
