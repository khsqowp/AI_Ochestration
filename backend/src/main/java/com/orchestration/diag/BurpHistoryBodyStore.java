package com.orchestration.diag;

import com.orchestration.files.FileProperties;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.HexFormat;
import java.util.Base64;
import org.springframework.stereotype.Service;

@Service
class BurpHistoryBodyStore {
  private final Path root;
  BurpHistoryBodyStore(FileProperties files) {
    root = Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("burp-history-bodies");
  }
  Sink open(boolean base64) throws IOException {
    Files.createDirectories(root);
    return new Sink(base64);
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
    Sink(boolean base64) throws IOException {
      this.base64 = base64;
      try { digest = MessageDigest.getInstance("SHA-256"); } catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
      temp = Files.createTempFile(root, ".body-", ".tmp");
      out = new DigestOutputStream(Files.newOutputStream(temp), digest);
    }
    void append(String text) throws IOException {
      if (invalid) return;
      if (!base64) { byte[] bytes = text.getBytes(StandardCharsets.UTF_8); out.write(bytes); size += bytes.length; return; }
      try {
        String compact = (carry + text).replaceAll("\\s", "");
        int count = compact.length() - compact.length() % 4;
        if (count > 0) { byte[] bytes = Base64.getDecoder().decode(compact.substring(0, count)); out.write(bytes); size += bytes.length; }
        carry = compact.substring(count);
      } catch (IllegalArgumentException malformed) { invalid = true; carry = ""; }
    }
    Body finish() throws IOException {
      try {
        if (invalid) { close(); Files.deleteIfExists(temp); return null; }
        if (base64 && !carry.isEmpty()) { byte[] bytes = Base64.getDecoder().decode(carry); out.write(bytes); size += bytes.length; }
        close();
        String hash = HexFormat.of().formatHex(digest.digest()); Path target = root.resolve(hash.substring(0, 2)).resolve(hash);
        Files.createDirectories(target.getParent());
        try { Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE); }
        catch (FileAlreadyExistsException duplicate) { Files.deleteIfExists(temp); }
        return new Body(hash, size);
      } catch (IllegalArgumentException invalidBase64) { close(); Files.deleteIfExists(temp); return null; }
    }
    void abort() throws IOException { close(); Files.deleteIfExists(temp); }
    @Override public void close() throws IOException { if (!closed) { closed = true; out.close(); } }
  }
  record Body(String ref, long size) {}
}
