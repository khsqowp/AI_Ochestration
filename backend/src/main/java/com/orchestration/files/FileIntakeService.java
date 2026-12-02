package com.orchestration.files;

import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import com.orchestration.n8n.N8nDispatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class FileIntakeService {
  private static final Logger log = LoggerFactory.getLogger(FileIntakeService.class);
  private final FileProperties properties;
  private final FileIntakeRepository jobs;
  private final N8nDispatcher n8nDispatcher;
  private final DocumentExtractionService extraction;
  private final long[] retryDelaysMs;

  @Autowired
  FileIntakeService(FileProperties properties, FileIntakeRepository jobs, N8nDispatcher n8nDispatcher, DocumentExtractionService extraction) {
    this(properties, jobs, n8nDispatcher, extraction, new long[] {5000, 15000});
  }

  FileIntakeService(FileProperties properties, FileIntakeRepository jobs, N8nDispatcher n8nDispatcher, DocumentExtractionService extraction, long[] retryDelaysMs) {
    this.properties = properties; this.jobs = jobs; this.n8nDispatcher = n8nDispatcher; this.extraction = extraction;
    this.retryDelaysMs = retryDelaysMs;
  }

  @PostConstruct
  void ensureDirectories() throws IOException {
    Files.createDirectories(originalsRoot());
    Files.createDirectories(obsidianRoot());
  }

  // lastScanAt 이후 수정된 파일만 후보로 좁혀 정상 상태의 DB 조회량을 줄이고, 재시작 뒤 전체 재검사
  // 때도 후보의 존재 여부는 파일별 왕복 대신 1000개씩 배치 조회한다.
  private volatile Instant lastScanAt = Instant.EPOCH;

  // 파일시스템/마운트에 따라 mtime이 초 단위로 반올림될 수 있어, 다음 커트라인을 스캔 시작 시각보다
  // 살짝 앞당겨(여유 2초) 잡는다 -- 그 경계에 걸린 파일은 다음 스캔에서 한 번 더(저렴하게) 재확인될
  // 뿐이지만, 여유를 안 두면 반올림 때문에 영영 걸러지지 않는 파일이 생길 수 있다.
  private static final java.time.Duration SCAN_CLOCK_SKEW_MARGIN = java.time.Duration.ofSeconds(2);

  @Scheduled(fixedDelayString = "${app.files.scan-delay-ms:30000}")
  @Transactional
  public void discoverNewOriginals() {
    Path root = originalsRoot();
    Instant scanStartedAt = Instant.now();
    try (Stream<Path> paths = Files.walk(root)) {
      List<Path> candidates = paths.filter(Files::isRegularFile).filter(path -> !path.getFileName().toString().equals(".gitkeep"))
          .filter(this::modifiedSinceLastScan)
          .toList();
      if (!candidates.isEmpty()) {
        List<String> sourcePaths = candidates.stream().map(this::sourcePathOf).toList();
        Set<String> existingSourcePaths = new HashSet<>();
        for (int start = 0; start < sourcePaths.size(); start += 1000) {
          existingSourcePaths.addAll(jobs.findExistingSourcePaths(sourcePaths.subList(start, Math.min(start + 1000, sourcePaths.size()))));
        }
        for (int i = 0; i < candidates.size(); i++) {
          if (!existingSourcePaths.contains(sourcePaths.get(i))) enqueueIfNew(candidates.get(i));
        }
      }
      lastScanAt = scanStartedAt.minus(SCAN_CLOCK_SKEW_MARGIN);
    } catch (IOException exception) {
      log.warn("originals_scan_failed root={}", root, exception);
    }
  }

  private boolean modifiedSinceLastScan(Path path) {
    try {
      return Files.getLastModifiedTime(path).toInstant().isAfter(lastScanAt);
    } catch (IOException exception) {
      return true; // mtime 조회 실패하면 안전하게 검사 대상에 포함
    }
  }

  // 업로드 파일은 디스크 충돌 방지를 위해 저장명 앞에 UUID를 붙인다(saveUpload) -- sourcePath는 그대로 둬서
  // 실제 파일 위치는 유지하되, 작업 제목/보고서에 노출되는 fileName에서는 그 접두어를 잘라낸다.
  private static final Pattern UPLOAD_UUID_PREFIX =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-");

  private Optional<EnqueueResult> enqueueIfNew(Path file) {
    String sourcePath = sourcePathOf(file);
    if (jobs.existsBySourcePath(sourcePath)) return Optional.empty();
    String fileName = UPLOAD_UUID_PREFIX.matcher(file.getFileName().toString()).replaceFirst("");
    String extension = extensionOf(fileName);
    FileIntakeJob job = jobs.save(new FileIntakeJob(sourcePath, fileName, extension));
    dispatchAttempt(job, 1);
    log.info("file_intake_queued sourcePath={} extension={}", sourcePath, extension);
    // Files under web/ are the source-collector's own crawl cache and already get analyzed as part of
    // that collection run (SourceCollectionService); reprocessing them here would duplicate that work.
    Optional<UUID> analysisTaskId = sourcePath.startsWith("web/") ? Optional.empty() : extraction.analyze(file, sourcePath, fileName, extension);
    return Optional.of(new EnqueueResult(job, analysisTaskId));
  }

  private String sourcePathOf(Path file) {
    return originalsRoot().relativize(file.toAbsolutePath().normalize()).toString();
  }

  private void dispatchAttempt(FileIntakeJob job, int attempt) {
    CompletableFuture<Integer> dispatch;
    try { dispatch = n8nDispatcher.dispatchFileIntake(job); }
    catch (Exception exception) { dispatch = CompletableFuture.failedFuture(exception); }
    dispatch.whenComplete((status, error) -> {
      synchronized (job) {
        if (error == null && status == null) { job.markDispatchIgnored(); jobs.save(job); return; }
        if (error == null && status >= 200 && status < 300) { job.markDispatchSucceeded(); jobs.save(job); return; }
        if (attempt <= retryDelaysMs.length) {
          job.markDispatchRetrying(attempt + 1); jobs.save(job);
          CompletableFuture.runAsync(() -> dispatchAttempt(job, attempt + 1),
              CompletableFuture.delayedExecutor(retryDelaysMs[attempt - 1], TimeUnit.MILLISECONDS));
        } else {
          job.markDispatchFailed(error == null ? "n8n HTTP " + status : "n8n 전송 실패: " + error.getMessage());
          jobs.save(job);
        }
      }
    });
  }

  @Transactional(readOnly = true)
  public List<FileIntakeJob> recent() { return jobs.findTop20ByOrderByDiscoveredAtDesc(); }

  public Optional<EnqueueResult> saveUpload(String originalFilename, byte[] content) throws IOException {
    String safeName = Path.of(originalFilename == null || originalFilename.isBlank() ? "upload" : originalFilename).getFileName().toString()
        .replaceAll("[^a-zA-Z0-9가-힣._ -]", "_");
    Path uploads = originalsRoot().resolve("uploads").resolve(java.time.LocalDate.now().toString());
    Files.createDirectories(uploads);
    Path target = uploads.resolve(java.util.UUID.randomUUID() + "-" + safeName).normalize();
    if (!target.startsWith(originalsRoot())) throw new IOException("invalid upload path");
    Files.write(target, content);
    return enqueueIfNew(target);
  }

  private Path originalsRoot() { return Path.of(properties.originalsPath()).toAbsolutePath().normalize(); }
  private Path obsidianRoot() { return Path.of(properties.obsidianPath()).toAbsolutePath().normalize(); }
  private String extensionOf(String name) { int index = name.lastIndexOf('.'); return index < 1 ? "unknown" : name.substring(index + 1).toLowerCase(Locale.ROOT); }
  public record EnqueueResult(FileIntakeJob job, Optional<UUID> analysisTaskId) {}
}
