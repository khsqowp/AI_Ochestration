package com.orchestration.diag;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import javax.xml.stream.*;
import org.springframework.stereotype.Service;

@Service
class BurpHistoryParser {
  private static final int BATCH_SIZE = 500;
  private final BurpHistoryBodyStore bodies;
  private final BurpHistoryBatchWriter writer;
  BurpHistoryParser(BurpHistoryBodyStore bodies, BurpHistoryBatchWriter writer) { this.bodies = bodies; this.writer = writer; }

  int parse(Path xml, BurpHistorySource source) throws Exception {
    XMLInputFactory factory = XMLInputFactory.newFactory();
    factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
    factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
    factory.setProperty(XMLInputFactory.IS_REPLACING_ENTITY_REFERENCES, false);
    List<BurpHistoryItem> batch = new ArrayList<>(BATCH_SIZE); int count = 0;
    try (InputStream in = new BufferedInputStream(new FileInputStream(xml.toFile()), 64 * 1024)) {
      XMLStreamReader reader = factory.createXMLStreamReader(in);
      boolean rootSeen = false;
      while (reader.hasNext()) {
        int event = reader.next();
        if (event == XMLStreamConstants.START_ELEMENT && !rootSeen) {
          if (!"items".equals(reader.getLocalName())) throw new XMLStreamException("Burp items 루트가 아닙니다.");
          rootSeen = true;
        } else if (event == XMLStreamConstants.START_ELEMENT && "item".equals(reader.getLocalName())) {
          Parsed parsed = readItem(reader);
          batch.add(toEntity(parsed, source)); count++;
          if (batch.size() == BATCH_SIZE) { writer.save(batch); batch.clear(); }
        }
      }
      reader.close();
      if (!rootSeen) throw new XMLStreamException("XML 루트가 없습니다.");
    } catch (Exception error) {
      if (!batch.isEmpty()) { writer.save(batch); batch.clear(); }
      throw new ParseFailure(count, error);
    }
    if (!batch.isEmpty()) writer.save(batch);
    return count;
  }

  private Parsed readItem(XMLStreamReader r) throws Exception {
    Map<String,String> v = new HashMap<>(); Map<String,BurpHistoryBodyStore.Body> body = new HashMap<>();
    String active = null; boolean encoded = false; BurpHistoryBodyStore.Sink sink = null;
    try { while (r.hasNext()) {
      int e = r.next();
      if (e == XMLStreamConstants.START_ELEMENT) {
        active = r.getLocalName();
        if (active.equals("host")) v.put("host_ip", r.getAttributeValue(null, "ip"));
        if (active.equals("request") || active.equals("response")) {
          encoded = "true".equalsIgnoreCase(r.getAttributeValue(null, "base64"));
          sink = bodies.open(encoded);
        }
      } else if ((e == XMLStreamConstants.CHARACTERS || e == XMLStreamConstants.CDATA || e == XMLStreamConstants.SPACE) && active != null) {
        if (active.equals("request") || active.equals("response")) sink.append(r.getText());
        else v.merge(active, r.getText(), String::concat);
      } else if (e == XMLStreamConstants.END_ELEMENT) {
        String name = r.getLocalName();
        if ((name.equals("request") || name.equals("response")) && sink != null) {
          try { body.put(name, sink.finish()); } catch (IOException io) { throw io; }
          sink = null; active = null;
        } else if (name.equals("item")) break;
        else active = null;
      }
    } } catch (Exception error) { if (sink != null) sink.abort(); throw error; }
    String url = v.getOrDefault("url", ""), path = v.getOrDefault("path", "");
    if (path.isBlank() && !url.isBlank()) path = url.replaceFirst("^[a-zA-Z][a-zA-Z0-9+.-]*://[^/?#]*", "");
    if (path.isBlank() && !url.isBlank()) path = "/";
    String host = v.getOrDefault("host", ""), method = v.getOrDefault("method", "");
    BurpHistoryBodyStore.Body req = body.get("request"), resp = body.get("response");
    String key = hash(host + "\u0001" + method + "\u0001" + url + "\u0001" + (req != null ? req.ref() : "") + "\u0001" + (resp != null ? resp.ref() : ""));
    String status = body.containsKey("response") && !v.getOrDefault("status", "").isBlank() ? v.get("status") : null;
    return new Parsed(key, host, method.isBlank()?"GET":method, url, path, path.contains("?") || url.contains("?"), status,
        number(v.get("responselength")), v.get("mimetype"), nullIfNullExtension(v.get("extension")), v.get("protocol"),
        v.get("host_ip"), v.get("comment"), v.get("time"), req, resp);
  }
  private BurpHistoryItem toEntity(Parsed p, BurpHistorySource s) {
    return new BurpHistoryItem(s.getId(), s.getUploadedByUserId(), limit(p.key,512), limit(p.host,255), limit(p.method,16), p.url,
        p.path, p.params, limit(p.status,10), p.responseLength, limit(p.mime,255), limit(p.extension,32), limit(p.protocol,16),
        limit(p.ip,64), limit(p.comment,500), limit(p.time,64), p.request == null ? null : p.request.ref(),
        p.response == null ? null : p.response.ref(), p.request == null ? null : p.request.size(), p.response == null ? null : p.response.size(),
        joinText(p.request, p.response));
  }
  private static String joinText(BurpHistoryBodyStore.Body request, BurpHistoryBodyStore.Body response) {
    String left=request==null?"":request.text(), right=response==null?"":response.text();
    if(left.isEmpty()) return right; if(right.isEmpty()) return left; return left+"\n"+right;
  }
  private static String hash(String value) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
    catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
  private static Long number(String s) { try { return s == null || s.isBlank() ? null : Long.parseLong(s.trim()); } catch (NumberFormatException e) { return null; } }
  private static String nullIfNullExtension(String s) { return "null".equalsIgnoreCase(s) ? "" : s; }
  private static String limit(String s, int n) { return s == null ? null : s.length() <= n ? s : s.substring(0,n); }
  private record Parsed(String key, String host, String method, String url, String path, boolean params, String status,
      Long responseLength, String mime, String extension, String protocol, String ip, String comment, String time,
      BurpHistoryBodyStore.Body request, BurpHistoryBodyStore.Body response) {}
  static class ParseFailure extends Exception {
    final int parsed; ParseFailure(int parsed, Throwable cause) { super(cause.getMessage(), cause); this.parsed = parsed; }
  }
}
