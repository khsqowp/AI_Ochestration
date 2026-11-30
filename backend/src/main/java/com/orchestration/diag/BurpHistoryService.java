package com.orchestration.diag;

import com.orchestration.files.FileProperties;
import jakarta.persistence.criteria.Predicate;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.time.Instant;
import java.util.*;
import java.util.HexFormat;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.*;
import org.springframework.dao.DataAccessException;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
class BurpHistoryService {
  private static final Logger log = LoggerFactory.getLogger(BurpHistoryService.class);
  private final BurpHistorySourceRepository sources;
  private final BurpHistoryItemRepository items;
  private final BurpHistoryParser parser;
  private final FileProperties files;
  BurpHistoryService(BurpHistorySourceRepository sources, BurpHistoryItemRepository items, BurpHistoryParser parser, FileProperties files) {
    this.sources = sources; this.items = items; this.parser = parser; this.files = files;
  }
  @Transactional
  BurpHistorySource create(String filename, long size, String hash, UUID user) {
    String name = filename == null || filename.isBlank() ? "upload.xml" : filename;
    if (name.length() > 255) name = name.substring(name.length()-255);
    return sources.save(new BurpHistorySource(name, hash, size, user));
  }
  @Transactional
  BurpHistorySource createUploading(String filename, long size, UUID user) {
    String name = filename == null || filename.isBlank() ? "upload.xml" : filename;
    if (name.length() > 255) name = name.substring(name.length()-255);
    return sources.save(BurpHistorySource.uploading(name, size, user));
  }
  @Transactional
  BurpHistorySource beginParsing(UUID id, UUID user, String hash) {
    BurpHistorySource source = source(id, user);
    if (!"UPLOADING".equals(source.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "업로드 중인 source가 아닙니다.");
    source.parsing(hash);
    return sources.save(source);
  }
  void requireUploading(UUID id, UUID user) {
    BurpHistorySource source = source(id, user);
    if (!"UPLOADING".equals(source.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT, "업로드 중인 source가 아닙니다.");
  }
  @Async("burpHistoryExecutor")
  public void parseAsync(UUID sourceId, String tempPath) {
    BurpHistorySource source = sources.findById(sourceId).orElse(null);
    if (source == null) { deleteTemp(tempPath); return; }
    try {
      int count = parser.parse(Path.of(tempPath), source);
      finish(sourceId, count, null);
      log.info("burp_history_parse_done source={} items={}", sourceId, count);
    } catch (Exception error) {
      int count = error instanceof BurpHistoryParser.ParseFailure failure ? failure.parsed : 0;
      String message = Optional.ofNullable(error.getMessage()).orElse(error.getClass().getSimpleName());
      finish(sourceId, count, message);
      log.warn("burp_history_parse_failed source={} items={} cause={}", sourceId, count, message);
    } finally { deleteTemp(tempPath); }
  }
  @Transactional
  void finish(UUID id, int count, String error) {
    sources.findById(id).ifPresent(source -> { if (error == null) source.finish(count); else source.fail(count, error.substring(0, Math.min(500,error.length()))); sources.save(source); });
  }
  @Transactional
  void failUpload(UUID id, String message) { finish(id, 0, message); }
  private void deleteTemp(String path) { try { Files.deleteIfExists(Path.of(path)); } catch (IOException e) { log.warn("burp_history_temp_delete_failed", e); } }
  List<BurpHistorySource> listSources(UUID user) { return sources.findByUploadedByUserIdOrderByUploadedAtDesc(user); }
  BurpHistorySource source(UUID id, UUID user) { return sources.findByIdAndUploadedByUserId(id,user).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); }
  @Transactional void deleteSource(UUID id, UUID user) {
    BurpHistorySource source = source(id,user);
    if ("UPLOADING".equals(source.getStatus())) deleteUploadDirectory(id);
    sources.delete(source); /* Content-addressed body files may be shared; orphan cleanup is deferred to a separate job. */
  }
  void cleanupExpiredUploads() {
    for (BurpHistorySource source : sources.findByStatusAndUploadedAtBefore("UPLOADING", Instant.now().minusSeconds(6 * 60 * 60))) {
      source.fail(0, "업로드 시간 초과로 취소됨"); sources.save(source); deleteUploadDirectory(source.getId());
    }
  }
  Path uploadDirectory(UUID id) { return Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("burp-history-uploads").resolve(id.toString()); }
  void deleteUploadDirectory(UUID id) {
    Path dir = uploadDirectory(id);
    try (var paths = Files.walk(dir)) { paths.sorted(Comparator.reverseOrder()).forEach(path -> { try { Files.deleteIfExists(path); } catch (IOException e) { throw new UncheckedIOException(e); } }); }
    catch (NoSuchFileException ignored) { }
    catch (IOException | UncheckedIOException e) { log.warn("burp_history_upload_delete_failed source={}", id, e); }
  }
  Page<BurpHistoryItem> search(UUID user, int page, int size, String host, String method, String status, String mime,
      String extension, String protocol, UUID sourceId, String q, boolean regex, String sort) {
    return search(user,page,size,host,method,status,mime,extension,protocol,sourceId,q,null,regex,sort);
  }
  Page<BurpHistoryItem> search(UUID user, int page, int size, String host, String method, String status, String mime,
      String extension, String protocol, UUID sourceId, String q, String bodyQ, boolean regex, String sort) {
    Map<String,String> allowed = Map.ofEntries(Map.entry("host","host"), Map.entry("method","method"), Map.entry("url","url"),
        Map.entry("path","path"), Map.entry("status","statusCode"), Map.entry("statusCode","statusCode"),
        Map.entry("mime","mimeType"), Map.entry("mimeType","mimeType"), Map.entry("extension","extension"),
        Map.entry("protocol","protocol"), Map.entry("capturedAt","capturedAt"),
        // 프론트엔드 서버 모드가 Params/Length/Notes/IP 컬럼 헤더 클릭 시 보내는 정렬 키.
        Map.entry("hasParams","hasParams"), Map.entry("responseLength","responseLength"),
        Map.entry("comment","comment"), Map.entry("ip","ip"));
    String[] parts = sort == null || sort.isBlank() ? new String[]{"capturedAt","desc"} : sort.split(",",-1);
    if (parts.length != 2 || !allowed.containsKey(parts[0]) || !(parts[1].equalsIgnoreCase("asc") || parts[1].equalsIgnoreCase("desc")))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"정렬 조건이 올바르지 않습니다.");
    Sort order = Sort.by(Sort.Direction.fromString(parts[1]),allowed.get(parts[0]));
    List<UUID> bodyMatchIds = bodyQ == null || bodyQ.isBlank() ? null : items.findIdsByBodyText(user.toString(),bodyQ.trim()).stream().map(bytes -> {
      java.nio.ByteBuffer b=java.nio.ByteBuffer.wrap(bytes); return new UUID(b.getLong(),b.getLong());
    }).toList();
    Specification<BurpHistoryItem> spec = (root, query, cb) -> {
      List<Predicate> p = new ArrayList<>(); p.add(cb.equal(root.get("uploadedByUserId"),user));
      if(bodyMatchIds != null) { if(bodyMatchIds.isEmpty()) p.add(cb.disjunction()); else p.add(root.get("id").in(bodyMatchIds)); }
      exact(p,root,cb,"host",host); exact(p,root,cb,"method",method); exact(p,root,cb,"statusCode",status);
      exact(p,root,cb,"mimeType",mime); exact(p,root,cb,"extension",extension); exact(p,root,cb,"protocol",protocol);
      if (sourceId != null) p.add(cb.equal(root.get("sourceId"),sourceId));
      if (q != null && !q.isBlank()) {
        if (regex) { String pattern=q.toLowerCase(Locale.ROOT); p.add(cb.or(cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("host")), cb.literal(pattern))),
            cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("url")), cb.literal(pattern))),
            cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("path")), cb.literal(pattern))),
            cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("comment")), cb.literal(pattern))))); }
        else { String literal=q.toLowerCase(Locale.ROOT).replace("\\","\\\\").replace("%","\\%").replace("_","\\_"); String like="%"+literal+"%"; p.add(cb.or(cb.like(cb.lower(root.get("host")),like,'\\'),cb.like(cb.lower(root.get("url")),like,'\\'),cb.like(cb.lower(root.get("path")),like,'\\'),cb.like(cb.lower(root.get("comment")),like,'\\'))); }
      }
      return cb.and(p.toArray(Predicate[]::new));
    };
    try { return items.findAll(spec, PageRequest.of(Math.max(0,page),Math.max(1,Math.min(size,500)),order)); }
    catch (DataAccessException error) { if (regex) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"정규식이 올바르지 않습니다.",error); throw error; }
  }
  BurpHistoryItem item(UUID id, UUID user) { return items.findByIdAndUploadedByUserId(id,user).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); }
  Path bodyPath(String hash) {
    if (hash == null || !hash.matches("[0-9a-f]{64}")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("burp-history-bodies").resolve(hash.substring(0,2)).resolve(hash);
  }
  private static void exact(List<Predicate> predicates, jakarta.persistence.criteria.Root<BurpHistoryItem> root,
      jakarta.persistence.criteria.CriteriaBuilder cb, String field, String value) { if (value != null && !value.isBlank()) predicates.add(cb.equal(cb.lower(root.get(field)),value.toLowerCase(Locale.ROOT))); }
  static String hash(Path path) throws Exception {
    MessageDigest digest=MessageDigest.getInstance("SHA-256");
    try (InputStream in=new DigestInputStream(Files.newInputStream(path),digest)) { in.transferTo(OutputStream.nullOutputStream()); }
    return HexFormat.of().formatHex(digest.digest());
  }
}
