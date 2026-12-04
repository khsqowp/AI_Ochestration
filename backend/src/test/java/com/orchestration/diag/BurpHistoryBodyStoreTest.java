package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import com.orchestration.files.FileProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class BurpHistoryBodyStoreTest {
  @TempDir Path temp;
  @Test void decodesValidUtf8AndLimitsCharacters() {
    assertEquals("요청 body", BurpHistoryBodyStore.decodeText("요청 body".getBytes(StandardCharsets.UTF_8)));
    String longText = "a".repeat(BurpHistoryBodyStore.TEXT_LIMIT + 1);
    assertEquals("a".repeat(BurpHistoryBodyStore.TEXT_LIMIT), BurpHistoryBodyStore.decodeText(longText.getBytes(StandardCharsets.UTF_8)));
  }
  @Test void rejectsTheWholeBodyWhenUtf8IsMalformed() {
    assertEquals("", BurpHistoryBodyStore.decodeText(new byte[] {'a', (byte) 0xc3, 0x28}));
  }
  @Test void hashesButDoesNotStoreDistinctBodiesAboveLimit() throws Exception {
    BurpHistoryBodyStore store = new BurpHistoryBodyStore(new FileProperties(temp.toString(), "", 1));
    byte[] first = new byte[(int) BurpHistoryBodyStore.MAX_STORED_BODY_BYTES + 1];
    java.util.Arrays.fill(first, (byte) 'a');
    byte[] second = first.clone(); second[second.length - 1] = 'b';
    BurpHistoryBodyStore.Body firstBody;
    BurpHistoryBodyStore.Body secondBody;
    try (BurpHistoryBodyStore.Sink sink = store.open(true)) { sink.append(Base64.getEncoder().encodeToString(first)); firstBody = sink.finish(); }
    try (BurpHistoryBodyStore.Sink sink = store.open(true)) { sink.append(Base64.getEncoder().encodeToString(second)); secondBody = sink.finish(); }
    assertNotEquals(firstBody.ref(), secondBody.ref());
    assertEquals(first.length, firstBody.size());
    assertEquals(second.length, secondBody.size());
    assertEquals(BurpHistoryBodyStore.TEXT_LIMIT, firstBody.text().length());
    assertFalse(Files.exists(store.path(firstBody.ref())));
    assertFalse(Files.exists(store.path(secondBody.ref())));
  }
  @Test void storesBodyAtLimit() throws Exception {
    BurpHistoryBodyStore store = new BurpHistoryBodyStore(new FileProperties(temp.toString(), "", 1));
    byte[] bytes = new byte[(int) BurpHistoryBodyStore.MAX_STORED_BODY_BYTES];
    java.util.Arrays.fill(bytes, (byte) 'a');
    BurpHistoryBodyStore.Body body;
    try (BurpHistoryBodyStore.Sink sink = store.open(true)) { sink.append(Base64.getEncoder().encodeToString(bytes)); body = sink.finish(); }
    assertEquals(bytes.length, body.size());
    assertEquals(bytes.length, Files.size(store.path(body.ref())));
  }
}
