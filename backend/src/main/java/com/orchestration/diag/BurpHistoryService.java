package com.orchestration.diag;

import com.orchestration.auth.AppUserRepository;
import com.orchestration.files.FileProperties;
import jakarta.persistence.criteria.Predicate;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.locks.Lock;
import java.util.concurrent.locks.ReentrantLock;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import java.util.HexFormat;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.*;
import org.springframework.dao.DataAccessException;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@Service
class BurpHistoryService {
  private static final Set<String> HIGHLIGHT_COLORS = Set.of("red","orange","yellow","green","cyan","blue","pink","purple","gray");
  static final long MAX_UPLOAD_BYTES = 5L * 1024 * 1024 * 1024;
  static final long MAX_STORAGE_BYTES = 100L * 1024 * 1024 * 1024;
  private static final int MAX_ACTIVE_CHUNK_UPLOADS_PER_USER = 1;
  private static final int MAX_ACTIVE_PARSE_JOBS_PER_USER = 2;
  private static final Logger log = LoggerFactory.getLogger(BurpHistoryService.class);
  private final BurpHistorySourceRepository sources;
  private final BurpHistoryStorageGuardRepository storageGuards;
  private final AppUserRepository users;
  private final BurpHistoryItemRepository items;
  private final BurpHistoryParser parser;
  private final BurpHistorySourceStatusWriter statusWriter;
  private final FileProperties files;
  private final BurpHistoryBodyStore bodies;
  private final BurpHistoryBodyTextBackfillBatch backfillBatch;
  private final Set<UUID> activeParses = java.util.concurrent.ConcurrentHashMap.newKeySet();
  private final ReentrantReadWriteLock parseLifecycle = new ReentrantReadWriteLock();
  private final ReentrantLock[] sourceLocks = createSourceLocks();
  @Autowired
  BurpHistoryService(BurpHistorySourceRepository sources, BurpHistoryStorageGuardRepository storageGuards,
      AppUserRepository users, BurpHistoryItemRepository items, BurpHistoryParser parser,
      BurpHistorySourceStatusWriter statusWriter, FileProperties files, BurpHistoryBodyStore bodies,
      BurpHistoryBodyTextBackfillBatch backfillBatch) {
    this.sources = sources; this.storageGuards = storageGuards; this.users = users; this.items = items;
    this.parser = parser; this.statusWriter = statusWriter; this.files = files; this.bodies = bodies; this.backfillBatch = backfillBatch;
  }
  BurpHistoryService(BurpHistorySourceRepository sources, BurpHistoryStorageGuardRepository storageGuards,
      AppUserRepository users, BurpHistoryItemRepository items, BurpHistoryParser parser,
      BurpHistorySourceStatusWriter statusWriter, FileProperties files) {
    this(sources, storageGuards, users, items, parser, statusWriter, files,
        new BurpHistoryBodyStore(files), new BurpHistoryBodyTextBackfillBatch(items, null));
  }
  void backfillBodyText() {
    long remaining = items.countMissingBodyText();
    if (remaining == 0) { log.info("burp_history_body_text_backfill_skip nothing_missing"); return; }
    log.info("burp_history_body_text_backfill_start remaining={}", remaining);
    int updated = 0;
    while (true) {
      Page<BurpHistoryItem> page = items.findMissingBodyText(PageRequest.of(0, 500));
      List<UUID> batch = page.getContent().stream().map(BurpHistoryItem::getId).toList();
      if (batch.isEmpty()) break;
      updated += backfillBatch.save(batch, this::readBodyText);
      log.info("burp_history_body_text_backfill_progress updated={}", updated);
    }
    log.info("burp_history_body_text_backfill_done updated={}", updated);
  }
  private String readBodyText(String ref) {
    if (ref == null) return "";
    try {
      Path path = bodyPath(ref);
      if (Files.size(path) > BurpHistoryBodyStore.MAX_STORED_BODY_BYTES) return "";
      return BurpHistoryBodyStore.decodeText(Files.readAllBytes(path));
    }
    catch (IOException missing) { return ""; }
  }
  @Transactional
  BurpHistorySource create(String filename, long size, String hash, UUID user) {
    requireUploadSize(size);
    lockStorageCapacity();
    users.findByIdForUpdate(user).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "인증 사용자를 찾을 수 없습니다."));
    requireGlobalStorageCapacity(size);
    requireParseCapacity(user);
    String name = filename == null || filename.isBlank() ? "upload.xml" : filename;
    if (name.length() > 255) name = name.substring(name.length()-255);
    return sources.save(new BurpHistorySource(name, hash, size, user));
  }
  @Transactional
  BurpHistorySource createUploading(String filename, long size, UUID user) {
    requireUploadSize(size);
    lockStorageCapacity();
    users.findByIdForUpdate(user).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "인증 사용자를 찾을 수 없습니다."));
    requireGlobalStorageCapacity(size);
    requireParseCapacity(user);
    if (sources.countByUploadedByUserIdAndStatus(user, "UPLOADING") >= MAX_ACTIVE_CHUNK_UPLOADS_PER_USER) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, "동시에 진행할 수 있는 Burp 업로드는 1개입니다.");
    }
    String name = filename == null || filename.isBlank() ? "upload.xml" : filename;
    if (name.length() > 255) name = name.substring(name.length()-255);
    return sources.save(BurpHistorySource.uploading(name, size, user));
  }
  private void lockStorageCapacity() {
    storageGuards.findByIdForUpdate(1).orElseThrow(() -> new IllegalStateException("Burp History storage guard row is missing"));
  }
  private void requireGlobalStorageCapacity(long incomingSize) {
    long reservedInFlight = sources.activeBytesByStatus("UPLOADING") + sources.activeBytesByStatus("PARSING");
    long storedBodies;
    try { storedBodies = directoryBytes(bodyRoot()); }
    catch (IOException error) { throw new ResponseStatusException(HttpStatus.INSUFFICIENT_STORAGE, "Burp History 저장소 사용량을 확인할 수 없습니다.", error); }
    if (storedBodies + reservedInFlight + incomingSize > MAX_STORAGE_BYTES) {
      throw new ResponseStatusException(HttpStatus.INSUFFICIENT_STORAGE, "Burp History 저장소의 사용 가능 한도 100 GiB를 초과합니다. 오래된 기록을 삭제한 뒤 저장소 정리가 끝나면 다시 시도하세요.");
    }
  }
  private Path bodyRoot() { return Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("burp-history-bodies"); }
  private static long directoryBytes(Path root) throws IOException {
    if (!Files.isDirectory(root)) return 0;
    try (var paths = Files.walk(root)) {
      return paths.filter(Files::isRegularFile).mapToLong(path -> {
        try { return Files.size(path); } catch (IOException error) { throw new UncheckedIOException(error); }
      }).sum();
    } catch (UncheckedIOException error) { throw error.getCause(); }
  }
  @Scheduled(fixedDelayString = "${app.diag.burp-history.body-cleanup-delay-ms:3600000}", initialDelayString = "${app.diag.burp-history.body-cleanup-initial-delay-ms:600000}")
  void cleanupOrphanBodies() {
    Lock cleanupLock = parseLifecycle.writeLock();
    if (!cleanupLock.tryLock()) return;
    try {
      // BodyStore writes content before the parsed item row is committed. Avoid racing any parser; age
      // alone is not enough if a large history is still being processed. The write lock spans the
      // reference check and deletion; parsers hold the read lock through item persistence.
      if (!activeParses.isEmpty() || sources.countByStatusAndUploadedAtAfter("PARSING", Instant.now().minusSeconds(6 * 60 * 60)) > 0) return;
      Path root = bodyRoot();
      if (!Files.isDirectory(root)) return;
      Instant cutoff = Instant.now().minusSeconds(24 * 60 * 60);
      try (var paths = Files.walk(root)) {
        for (Path path : paths.filter(Files::isRegularFile).toList()) {
          String hash = path.getFileName().toString();
          if (!hash.matches("[0-9a-f]{64}")) continue;
          try {
            if (Files.getLastModifiedTime(path).toInstant().isBefore(cutoff) && items.countBodyReferences(hash) == 0) Files.deleteIfExists(path);
          } catch (IOException error) { log.warn("burp_history_orphan_body_cleanup_failed hash={}", hash, error); }
        }
      } catch (IOException error) { log.warn("burp_history_body_cleanup_scan_failed", error); }
    } finally {
      cleanupLock.unlock();
    }
  }
  void requireParseCapacity(UUID user) {
    long reservedJobs = sources.countByUploadedByUserIdAndStatus(user, "PARSING")
        + sources.countByUploadedByUserIdAndStatus(user, "UPLOADING");
    if (reservedJobs >= MAX_ACTIVE_PARSE_JOBS_PER_USER) {
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "동시에 처리할 수 있는 Burp History 파일은 최대 2개입니다.");
    }
  }
  private static ReentrantLock[] createSourceLocks() {
    ReentrantLock[] locks = new ReentrantLock[64];
    Arrays.setAll(locks, ignored -> new ReentrantLock());
    return locks;
  }
  private ReentrantLock sourceLock(UUID id) { return sourceLocks[(id.hashCode() & Integer.MAX_VALUE) % sourceLocks.length]; }
  Lock lockSourceOperation(UUID id) {
    ReentrantLock lock = sourceLock(id);
    lock.lock();
    return lock;
  }
  private static void requireUploadSize(long size) {
    if (size <= 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "파일 크기는 0보다 커야 합니다.");
    if (size > MAX_UPLOAD_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Burp History 파일은 5 GiB 이하만 업로드할 수 있습니다.");
  }
  @Transactional
  BurpHistorySource beginParsing(UUID id, UUID user, String hash) {
    BurpHistorySource source = sources.findByIdAndUploadedByUserIdForUpdate(id, user)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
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
    Lock sourceGuard = lockSourceOperation(sourceId);
    Lock parseLock = parseLifecycle.readLock();
    parseLock.lock();
    activeParses.add(sourceId);
    try {
      BurpHistorySource source = sources.findById(sourceId).orElse(null);
      if (source == null || !"PARSING".equals(source.getStatus())) return;
      int count = parser.parse(Path.of(tempPath), source);
      finish(sourceId, count, null);
      log.info("burp_history_parse_done source={} items={}", sourceId, count);
    } catch (Exception error) {
      int count = error instanceof BurpHistoryParser.ParseFailure failure ? failure.parsed : 0;
      String message = Optional.ofNullable(error.getMessage()).orElse(error.getClass().getSimpleName());
      finish(sourceId, count, message);
      log.warn("burp_history_parse_failed source={} items={} cause={}", sourceId, count, message);
    } finally { activeParses.remove(sourceId); deleteTemp(tempPath); parseLock.unlock(); sourceGuard.unlock(); }
  }
  void finish(UUID id, int count, String error) {
    statusWriter.finishIfParsing(id, count, error);
  }
  @Transactional
  void failUpload(UUID id, String message) { finish(id, 0, message); }
  @Transactional
  void failUploadingIfStillUploading(UUID id, UUID user, String message) {
    sources.findByIdAndUploadedByUserIdForUpdate(id, user).ifPresent(source -> {
      if ("UPLOADING".equals(source.getStatus())) { source.fail(0, message); sources.save(source); }
    });
  }
  @Transactional
  void failParsingIfStillParsing(UUID id, UUID user, String message) {
    sources.findByIdAndUploadedByUserIdForUpdate(id, user).ifPresent(source -> {
      if ("PARSING".equals(source.getStatus())) { source.fail(0, message); sources.save(source); }
    });
  }
  private void deleteTemp(String path) { try { Files.deleteIfExists(Path.of(path)); } catch (IOException e) { log.warn("burp_history_temp_delete_failed", e); } }
  List<BurpHistorySource> listSources(UUID user) { return sources.findByUploadedByUserIdOrderByUploadedAtDesc(user); }
  BurpHistorySource source(UUID id, UUID user) { return sources.findByIdAndUploadedByUserId(id,user).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); }
  void deleteSource(UUID id, UUID user) {
    Lock sourceGuard = lockSourceOperation(id);
    try {
      String status = statusWriter.deleteOwned(id, user);
      if ("UPLOADING".equals(status)) deleteUploadDirectory(id);
      // Content-addressed body files may be shared; orphan cleanup is deferred to a separate job.
    } finally {
      sourceGuard.unlock();
    }
  }
  void cleanupExpiredUploads() {
    Instant now = Instant.now();
    Map<String, Instant> cutoffs = Map.of("UPLOADING", now.minusSeconds(30 * 60), "PARSING", now.minusSeconds(6 * 60 * 60));
    for (String status : List.of("UPLOADING", "PARSING")) {
      Instant cutoff = cutoffs.get(status);
      for (BurpHistorySource candidate : sources.findByStatusAndUploadedAtBefore(status, cutoff)) {
        ReentrantLock sourceGuard = sourceLock(candidate.getId());
        if (!sourceGuard.tryLock()) continue;
        try {
          // The per-source guard remains held until the transactional status update commits. A
          // queued parser that starts afterward must reread the now-terminal state before parsing.
          String expiredStatus = statusWriter.expireIfOld(candidate.getId(), status, cutoff);
          if (expiredStatus == null) continue;
          if ("UPLOADING".equals(status)) deleteUploadDirectory(candidate.getId());
          else log.warn("burp_history_parse_expired source={}", candidate.getId());
        } finally {
          sourceGuard.unlock();
        }
      }
    }
  }
  Path uploadDirectory(UUID id) { return Path.of(files.originalsPath()).toAbsolutePath().normalize().resolve("burp-history-uploads").resolve(id.toString()); }
  void deleteUploadDirectory(UUID id) {
    Path dir = uploadDirectory(id);
    try (var paths = Files.walk(dir)) { paths.sorted(Comparator.reverseOrder()).forEach(path -> { try { Files.deleteIfExists(path); } catch (IOException e) { throw new UncheckedIOException(e); } }); }
    catch (NoSuchFileException ignored) { }
    catch (IOException | UncheckedIOException e) { log.warn("burp_history_upload_delete_failed source={}", id, e); }
  }
  /** List-row projection: selects only the columns the list API returns, never the MEDIUMTEXT body_text. */
  record ItemRow(UUID id, UUID sourceId, String host, String method, String url, String path, boolean hasParams, String statusCode,
      Long responseLength, String mimeType, String extension, String protocol, String ip, String comment, String highlightColor, String capturedAt,
      Long requestSize, Long responseSize, String responseBodyRef) {}
  Page<ItemRow> search(UUID user, int page, int size, String host, String method, String status, String mime,
      String extension, String protocol, UUID sourceId, String q, boolean regex, String sort) {
    return search(user,page,size,host,method,status,mime,extension,protocol,sourceId,q,null,regex,sort);
  }
  Page<ItemRow> search(UUID user, int page, int size, String host, String method, String status, String mime,
      String extension, String protocol, UUID sourceId, String q, String bodyQ, boolean regex, String sort) {
    return search(user,page,size,host,method,status,mime,extension,protocol,sourceId,q,bodyQ,regex,sort,null,null);
  }
  Page<ItemRow> search(UUID user, int page, int size, String host, String method, String status, String mime,
      String extension, String protocol, UUID sourceId, String q, String bodyQ, boolean regex, String sort,
      Boolean hasNote, Boolean hasHighlight) {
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
    String bodyQuery = bodyQ == null ? "" : bodyQ.trim().replace("\"", "");
    List<UUID> bodyMatchIds = matchIds(items::findIdsByBodyText, user, bodyQuery, "본문 검색어가 올바르지 않습니다.");
    // ngram min token size is 2 (server default) -- a 1-char query can't be looked up via the
    // fulltext index, so it falls back to the old unindexed LIKE scan (rare in practice, and cheap
    // anyway since 1-char terms match so broadly that the (user,capturedAt) index exits early).
    String literalQuery = regex || q == null ? "" : q.trim();
    List<UUID> qMatchIds = literalQuery.length() < 2 ? null
        : matchIds(items::findIdsByText, user, literalQuery, "검색어가 올바르지 않습니다.");
    Specification<BurpHistoryItem> spec = (root, query, cb) -> {
      List<Predicate> p = new ArrayList<>(); p.add(cb.equal(root.get("uploadedByUserId"),user));
      if(bodyMatchIds != null) { if(bodyMatchIds.isEmpty()) p.add(cb.disjunction()); else p.add(root.get("id").in(bodyMatchIds)); }
      exact(p,root,cb,"host",host); exact(p,root,cb,"method",method); exact(p,root,cb,"statusCode",status);
      exact(p,root,cb,"mimeType",mime); exact(p,root,cb,"extension",extension); exact(p,root,cb,"protocol",protocol);
      if (Boolean.TRUE.equals(hasNote)) p.add(cb.and(cb.isNotNull(root.get("comment")),cb.notEqual(root.get("comment"),"")));
      if (Boolean.TRUE.equals(hasHighlight)) p.add(cb.isNotNull(root.get("highlightColor")));
      if (sourceId != null) p.add(cb.equal(root.get("sourceId"),sourceId));
      if (q != null && !q.isBlank()) {
        if (regex) { String pattern=q.toLowerCase(Locale.ROOT); p.add(cb.or(cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("host")), cb.literal(pattern))),
            cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("url")), cb.literal(pattern))),
            cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("path")), cb.literal(pattern))),
            cb.isTrue(cb.function("regexp_like", Boolean.class, cb.lower(root.get("comment")), cb.literal(pattern))))); }
        else if (qMatchIds != null) { if(qMatchIds.isEmpty()) p.add(cb.disjunction()); else p.add(root.get("id").in(qMatchIds)); }
        else { String literal=q.toLowerCase(Locale.ROOT).replace("\\","\\\\").replace("%","\\%").replace("_","\\_"); String like="%"+literal+"%"; p.add(cb.or(cb.like(cb.lower(root.get("host")),like,'\\'),cb.like(cb.lower(root.get("url")),like,'\\'),cb.like(cb.lower(root.get("path")),like,'\\'),cb.like(cb.lower(root.get("comment")),like,'\\'))); }
      }
      return cb.and(p.toArray(Predicate[]::new));
    };
    Pageable pageable = PageRequest.of(Math.max(0,page),Math.max(1,Math.min(size,500)),order);
    try { return items.findBy(spec, q2 -> q2.as(ItemRow.class).page(pageable)); }
    catch (DataAccessException error) { if (regex) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"정규식이 올바르지 않습니다.",error); throw error; }
  }
  private interface FulltextLookup { List<byte[]> apply(String user, String query); }
  private static List<UUID> matchIds(FulltextLookup lookup, UUID user, String query, String badQueryMessage) {
    if (query.isEmpty()) return null;
    try {
      return lookup.apply(user.toString(), query).stream()
          .map(bytes -> { java.nio.ByteBuffer b=java.nio.ByteBuffer.wrap(bytes); return new UUID(b.getLong(),b.getLong()); })
          .toList();
    } catch (DataAccessException error) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST,badQueryMessage,error); }
  }
  BurpHistoryItem item(UUID id, UUID user) { return items.findByIdAndUploadedByUserId(id,user).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND)); }
  @Transactional
  BurpHistoryItem updateAnnotation(UUID id, UUID user, String comment, String highlightColor) {
    BurpHistoryItem found=item(id,user);
    if (comment != null) found.setComment(comment.isBlank()?null:limit(comment,500));
    if (highlightColor != null) {
      String color=highlightColor.isBlank()?null:highlightColor.trim().toLowerCase(Locale.ROOT);
      if (color != null && !HIGHLIGHT_COLORS.contains(color)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"하이라이트 색상이 올바르지 않습니다.");
      found.setHighlightColor(color);
    }
    return items.save(found);
  }
  private static String limit(String value,int length) { return value.length()>length?value.substring(0,length):value; }
  Path bodyPath(String hash) {
    if (hash == null || !hash.matches("[0-9a-f]{64}")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return bodies.path(hash);
  }
  private static void exact(List<Predicate> predicates, jakarta.persistence.criteria.Root<BurpHistoryItem> root,
      jakarta.persistence.criteria.CriteriaBuilder cb, String field, String value) { if (value != null && !value.isBlank()) predicates.add(cb.equal(cb.lower(root.get(field)),value.toLowerCase(Locale.ROOT))); }
  static String hash(Path path) throws Exception {
    MessageDigest digest=MessageDigest.getInstance("SHA-256");
    try (InputStream in=new DigestInputStream(Files.newInputStream(path),digest)) { in.transferTo(OutputStream.nullOutputStream()); }
    return HexFormat.of().formatHex(digest.digest());
  }
}
