package com.orchestration.diag;

import com.orchestration.files.FileProperties;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.*;
import java.util.HexFormat;
import java.util.Base64;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
class BurpHistoryBodyStore {
  static final int TEXT_LIMIT = 100_000;
  static final long MAX_STORED_BODY_BYTES = 10L * 1024 * 1024;
  // Files.createTempFile() always forces mode 0600 regardless of umask — if the app's
  // container uid ever changes, those files become unreadable by the new uid. Force
  // a fixed, wider mode on every stored body so a uid change can't repeat this outage.
  private static final Set<PosixFilePermission> STORED_FILE_PERMS =
      PosixFilePermissions.fromString("rw-r--r--");
  private final Path root;
  BurpHistoryBodyStore(FileProperties files) {
    root = Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("burp-history-bodies");
  }
  Sink open(boolean base64) throws IOException {
    Files.createDirectories(root);
    return new Sink(base64);
  }
  Path path(String hash) { return root.resolve(hash.substring(0, 2)).resolve(hash); }
  static String decodeText(byte[] bytes) {
    try {
      CharBuffer chars = StandardCharsets.UTF_8.newDecoder()
          .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
          .decode(ByteBuffer.wrap(bytes));
      return chars.length() > TEXT_LIMIT ? chars.subSequence(0, TEXT_LIMIT).toString() : chars.toString();
    } catch (CharacterCodingException invalid) { return ""; }
  }
  final class Sink implements AutoCloseable {
    private final Path temp;
    private final MessageDigest digest;
    private final OutputStream out;
    private final boolean base64;
    private String carry = "";
    private long size;
    private boolean closed;
    private boolean invalid;
    private final CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT);
    private final StringBuilder text = new StringBuilder(TEXT_LIMIT);
    private byte[] utf8Carry = new byte[0];
    private boolean binary;
    Sink(boolean base64) throws IOException {
      this.base64 = base64;
      try { digest = MessageDigest.getInstance("SHA-256"); } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
      temp = Files.createTempFile(root, ".body-", ".tmp");
      out = new DigestOutputStream(Files.newOutputStream(temp), digest);
    }
    void append(String text) throws IOException {
      if (invalid) return;
      if (!base64) { byte[] bytes = text.getBytes(StandardCharsets.UTF_8); write(bytes); return; }
      try {
        String compact = (carry + text).replaceAll("\\s", "");
        int count = compact.length() - compact.length() % 4;
        if (count > 0) write(Base64.getDecoder().decode(compact.substring(0, count)));
        carry = compact.substring(count);
      } catch (IllegalArgumentException malformed) { invalid = true; carry = ""; }
    }
    private void write(byte[] bytes) throws IOException {
      out.write(bytes); size += bytes.length;
      if (binary) return;
      ByteBuffer input = ByteBuffer.allocate(utf8Carry.length + bytes.length).put(utf8Carry).put(bytes);
      input.flip(); CharBuffer chars = CharBuffer.allocate(8192);
      while (true) {
        CoderResult result = decoder.decode(input, chars, false); chars.flip();
        int remaining = TEXT_LIMIT - text.length(); if (remaining > 0) text.append(chars, 0, Math.min(remaining, chars.remaining()));
        chars.clear(); if (result.isError()) { binary = true; text.setLength(0); utf8Carry = new byte[0]; return; }
        if (!result.isOverflow()) break;
      }
      utf8Carry = new byte[input.remaining()]; input.get(utf8Carry);
    }
    Body finish() throws IOException {
      try {
        if (invalid) { close(); Files.deleteIfExists(temp); return null; }
        if (base64 && !carry.isEmpty()) write(Base64.getDecoder().decode(carry));
        if (!binary) {
          ByteBuffer input = ByteBuffer.wrap(utf8Carry); CharBuffer chars = CharBuffer.allocate(Math.max(1, utf8Carry.length));
          CoderResult result = decoder.decode(input, chars, true); if (!result.isError()) result = decoder.flush(chars);
          if (result.isError()) { binary = true; text.setLength(0); }
          else { chars.flip(); int remaining = TEXT_LIMIT - text.length(); if (remaining > 0) text.append(chars, 0, Math.min(remaining, chars.remaining())); }
        }
        close();
        String hash = HexFormat.of().formatHex(digest.digest());
        if (size <= MAX_STORED_BODY_BYTES) {
          Path target = root.resolve(hash.substring(0, 2)).resolve(hash);
          Files.createDirectories(target.getParent());
          try {
            Files.setPosixFilePermissions(temp, STORED_FILE_PERMS);
            Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE);
          } catch (FileAlreadyExistsException duplicate) { Files.deleteIfExists(temp); }
        } else Files.deleteIfExists(temp);
        return new Body(hash, size, binary ? "" : text.toString());
      } catch (IllegalArgumentException invalidBase64) { close(); Files.deleteIfExists(temp); return null; }
    }
    void abort() throws IOException { close(); Files.deleteIfExists(temp); }
    @Override public void close() throws IOException { if (!closed) { closed = true; out.close(); } }
  }
  record Body(String ref, long size, String text) {}
}
