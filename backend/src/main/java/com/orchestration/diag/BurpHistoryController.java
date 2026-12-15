package com.orchestration.diag;

import com.orchestration.auth.AuthService;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.InputStreamResource;
import org.springframework.data.domain.Page;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/diag/burp-history")
class BurpHistoryController {
  private static final String COOKIE = "orchestration_session";
  private static final int MAX_CHUNK_BYTES = 16 * 1024 * 1024;
  private static final int MAX_CHUNK_COUNT = 400;
  private final BurpHistoryService service;
  private final AuthService auth;
  private final UUID ownerId;
  @Autowired
  BurpHistoryController(BurpHistoryService service, AuthService auth, @Value("${app.diag.evidence.owner-user-id:}") String owner) {
    this.service=service; this.auth=auth; ownerId=owner.isBlank()?null:UUID.fromString(owner);
  }
  @PostMapping("/uploads")
  UploadResponse startUpload(@RequestBody StartUploadRequest request, @AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) throws IOException {
    UUID user=authorized(principal,token);
    if (request.totalSize() <= 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"파일 크기는 0보다 커야 합니다.");
    if (request.totalSize() > BurpHistoryService.MAX_UPLOAD_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"Burp History 파일은 5 GiB 이하만 업로드할 수 있습니다.");
    BurpHistorySource source=service.createUploading(request.filename(),request.totalSize(),user);
    Files.createDirectories(service.uploadDirectory(source.getId()));
    return new UploadResponse(source.getId(),source.getStatus());
  }
  @PutMapping(value="/uploads/{id}/chunks/{index}",consumes={MediaType.APPLICATION_OCTET_STREAM_VALUE,MediaType.ALL_VALUE})
  ChunkResponse uploadChunk(@PathVariable UUID id,@PathVariable int index,@RequestBody byte[] bytes,
      @AuthenticationPrincipal AuthService.UserProfile principal,@CookieValue(value=COOKIE,required=false) String token) throws IOException {
    UUID user=authorized(principal,token);
    java.util.concurrent.locks.Lock sourceGuard=service.lockSourceOperation(id);
    try {
    if(index<0 || index>=MAX_CHUNK_COUNT || bytes.length==0 || bytes.length>MAX_CHUNK_BYTES) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"청크 인덱스 또는 크기가 올바르지 않습니다.");
    BurpHistorySource source=service.source(id,user);
    if(!"UPLOADING".equals(source.getStatus())) throw new ResponseStatusException(HttpStatus.CONFLICT,"업로드 중인 source가 아닙니다.");
    Path dir=service.uploadDirectory(id); Files.createDirectories(dir);
    Path chunk=dir.resolve("chunk-"+index);
    long currentBytes=chunkBytes(dir);
    long replacedBytes=Files.isRegularFile(chunk)?Files.size(chunk):0;
    if(currentBytes-replacedBytes+bytes.length>source.getSizeBytes()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"청크 합계가 선언한 파일 크기를 초과합니다.");
    Files.write(chunk,bytes);
    return new ChunkResponse(index,bytes.length);
    } finally { sourceGuard.unlock(); }
  }
  @PostMapping("/uploads/{id}/complete")
  UploadResponse completeUpload(@PathVariable UUID id,@RequestBody CompleteUploadRequest request,
      @AuthenticationPrincipal AuthService.UserProfile principal,@CookieValue(value=COOKIE,required=false) String token) throws IOException {
    UUID user=authorized(principal,token);
    java.util.concurrent.locks.Lock sourceGuard=service.lockSourceOperation(id);
    try {
    service.requireUploading(id,user);
    if(request.chunkCount()<=0 || request.chunkCount()>MAX_CHUNK_COUNT) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"청크 수가 올바르지 않습니다.");
    Path dir=service.uploadDirectory(id);
    for(int i=0;i<request.chunkCount();i++) if(!Files.isRegularFile(dir.resolve("chunk-"+i))) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"누락된 청크가 있습니다.");
    long receivedBytes=chunkBytes(dir);
    if(receivedBytes!=service.source(id,user).getSizeBytes()) {
      service.failUploadingIfStillUploading(id,user,"업로드 청크 합계가 선언한 크기와 다릅니다.");
      service.deleteUploadDirectory(id);
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"업로드 크기가 선언값과 다릅니다.");
    }
    Path joined=Files.createTempFile("burp-history-", ".xml");
    boolean parsingClaimAttempted=false;
    boolean parsingClaimed=false;
    try {
      MessageDigest digest=MessageDigest.getInstance("SHA-256");
      try(OutputStream out=new DigestOutputStream(Files.newOutputStream(joined),digest)) {
        for(int i=0;i<request.chunkCount();i++) try(InputStream in=Files.newInputStream(dir.resolve("chunk-"+i))) { in.transferTo(out); }
      }
      if(Files.size(joined)!=service.source(id,user).getSizeBytes()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"업로드 크기가 선언값과 다릅니다.");
      parsingClaimAttempted=true;
      BurpHistorySource source=service.beginParsing(id,user,HexFormat.of().formatHex(digest.digest()));
      parsingClaimed=true;
      service.deleteUploadDirectory(id);
      service.parseAsync(id,joined.toString());
      return new UploadResponse(source.getId(),source.getStatus());
    } catch(IOException|RuntimeException failure) {
      Files.deleteIfExists(joined);
      if(parsingClaimed) service.failParsingIfStillParsing(id,user,"업로드를 완료하지 못했습니다.");
      else if(!parsingClaimAttempted) service.failUploadingIfStillUploading(id,user,"업로드를 완료하지 못했습니다.");
      service.deleteUploadDirectory(id);
      throw failure;
    }
    catch(NoSuchAlgorithmException impossible) { Files.deleteIfExists(joined); throw new IllegalStateException(impossible); }
    } finally { sourceGuard.unlock(); }
  }
  @PostMapping(value="/sources",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
  UploadResponse upload(@RequestParam("file") MultipartFile file, @AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) throws IOException {
    UUID user=authorized(principal,token);
    if(file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"파일이 비어 있습니다.");
    if(file.getSize()>BurpHistoryService.MAX_UPLOAD_BYTES) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"Burp History 파일은 5 GiB 이하만 업로드할 수 있습니다.");
    Path temp=Files.createTempFile("burp-history-", ".xml");
    BurpHistorySource source=null;
    try {
      MessageDigest digest; try { digest=MessageDigest.getInstance("SHA-256"); } catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
      long copied;
      try(InputStream in=new DigestInputStream(file.getInputStream(),digest); OutputStream out=Files.newOutputStream(temp)){copied=copyLimited(in,out,BurpHistoryService.MAX_UPLOAD_BYTES);}
      if(copied!=file.getSize()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"전송된 파일 크기가 선언값과 다릅니다.");
      source=service.create(file.getOriginalFilename(),file.getSize(),HexFormat.of().formatHex(digest.digest()),user);
      service.parseAsync(source.getId(),temp.toString());
      return new UploadResponse(source.getId(),source.getStatus());
    } catch(IOException|RuntimeException failure) {
      if(source!=null) service.failUpload(source.getId(),"파싱 작업을 시작하지 못했습니다.");
      Files.deleteIfExists(temp); throw failure;
    }
  }
  @GetMapping("/sources") List<SourceResponse> sources(@AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) {
    return service.listSources(authorized(principal,token)).stream().map(SourceResponse::from).toList();
  }
  @GetMapping("/sources/{id}") SourceResponse source(@PathVariable UUID id,@AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) { return SourceResponse.from(service.source(id,authorized(principal,token))); }
  @DeleteMapping("/sources/{id}") ResponseEntity<Void> delete(@PathVariable UUID id,@AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) { service.deleteSource(id,authorized(principal,token)); return ResponseEntity.noContent().build(); }
  @GetMapping("/items") Page<ItemResponse> items(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="200") int size,
      @RequestParam(required=false) String host,@RequestParam(required=false) String method,@RequestParam(required=false) String status,
      @RequestParam(required=false) String mime,@RequestParam(required=false) String extension,@RequestParam(required=false) String protocol,
      @RequestParam(required=false) UUID sourceId,@RequestParam(required=false) String q,@RequestParam(required=false) String bodyQ,@RequestParam(defaultValue="false") boolean regex,@RequestParam(required=false) String sort,
      @RequestParam(required=false) Boolean hasNote,@RequestParam(required=false) Boolean hasHighlight,
      @AuthenticationPrincipal AuthService.UserProfile principal,@CookieValue(value=COOKIE,required=false) String token) {
    return service.search(authorized(principal,token),page,size,host,method,status,mime,extension,protocol,sourceId,q,bodyQ,regex,sort,hasNote,hasHighlight).map(ItemResponse::from);
  }
  @PatchMapping("/items/{id}") ItemResponse updateItem(@PathVariable UUID id,@RequestBody UpdateItemRequest request,
      @AuthenticationPrincipal AuthService.UserProfile principal,@CookieValue(value=COOKIE,required=false) String token) {
    UUID user=authorized(principal,token);
    return ItemResponse.from(service.updateAnnotation(id,user,request.comment(),request.highlightColor()));
  }
  @GetMapping("/items/{id}/request") ResponseEntity<InputStreamResource> request(@PathVariable UUID id,@AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) throws IOException { return body(id,authorized(principal,token),true); }
  @GetMapping("/items/{id}/response") ResponseEntity<InputStreamResource> response(@PathVariable UUID id,@AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) throws IOException { return body(id,authorized(principal,token),false); }
  private ResponseEntity<InputStreamResource> body(UUID id,UUID user,boolean request) throws IOException {
    BurpHistoryItem item=service.item(id,user); String ref=request?item.getRequestBodyRef():item.getResponseBodyRef();
    if(ref==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    Path path=service.bodyPath(ref); if(!Files.isRegularFile(path)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).contentLength(Files.size(path)).body(new InputStreamResource(Files.newInputStream(path)));
  }
  private static long chunkBytes(Path dir) throws IOException {
    if(!Files.isDirectory(dir)) return 0;
    try(var paths=Files.list(dir)) {
      return paths.filter(Files::isRegularFile).filter(path->path.getFileName().toString().matches("chunk-[0-9]+"))
          .mapToLong(path->{try{return Files.size(path);}catch(IOException exception){throw new UncheckedIOException(exception);}}).sum();
    } catch(UncheckedIOException exception) { throw exception.getCause(); }
  }
  private static long copyLimited(InputStream input,OutputStream output,long limit) throws IOException {
    byte[] buffer=new byte[64*1024]; long copied=0; int count;
    while((count=input.read(buffer))!=-1) {
      copied+=count;
      if(copied>limit) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE,"Burp History 파일은 5 GiB 이하만 업로드할 수 있습니다.");
      output.write(buffer,0,count);
    }
    return copied;
  }
  private UUID authorized(AuthService.UserProfile principal,String token) {
    if(principal==null&&(token==null||token.isBlank())) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"인증이 필요합니다.");
    AuthService.UserProfile user=principal!=null?principal:auth.validate(token).orElse(null);
    if(user==null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"인증이 필요합니다.");
    UUID id=UUID.fromString(user.id()); if(ownerId==null||!ownerId.equals(id)) throw new ResponseStatusException(HttpStatus.FORBIDDEN); return id;
  }
  record UploadResponse(UUID id,String status) {}
  record StartUploadRequest(String filename,long totalSize) {}
  record ChunkResponse(int index,long size) {}
  record CompleteUploadRequest(int chunkCount) {}
  record UpdateItemRequest(String comment,String highlightColor) {}
  record SourceResponse(UUID id,String originalFilename,String status,int itemCount,String errorMessage,long sizeBytes,java.time.Instant uploadedAt,java.time.Instant completedAt) {
    static SourceResponse from(BurpHistorySource s){return new SourceResponse(s.getId(),s.getOriginalFilename(),s.getStatus(),s.getItemCount(),s.getErrorMessage(),s.getSizeBytes(),s.getUploadedAt(),s.getCompletedAt());}
  }
  record ItemResponse(UUID id,UUID sourceId,String host,String method,String url,String path,boolean hasParams,String statusCode,
      Long responseLength,String mimeType,String extension,String protocol,String ip,String comment,String highlightColor,String capturedAt,Long requestSize,Long responseSize,String responseBodyRef) {
    static ItemResponse from(BurpHistoryItem i){return new ItemResponse(i.getId(),i.getSourceId(),i.getHost(),i.getMethod(),i.getUrl(),i.getPath(),i.isHasParams(),i.getStatusCode(),i.getResponseLength(),i.getMimeType(),i.getExtension(),i.getProtocol(),i.getIp(),i.getComment(),i.getHighlightColor(),i.getCapturedAt(),i.getRequestSize(),i.getResponseSize(),i.getResponseBodyRef());}
    static ItemResponse from(BurpHistoryService.ItemRow i){return new ItemResponse(i.id(),i.sourceId(),i.host(),i.method(),i.url(),i.path(),i.hasParams(),i.statusCode(),i.responseLength(),i.mimeType(),i.extension(),i.protocol(),i.ip(),i.comment(),i.highlightColor(),i.capturedAt(),i.requestSize(),i.responseSize(),i.responseBodyRef());}
  }
}
