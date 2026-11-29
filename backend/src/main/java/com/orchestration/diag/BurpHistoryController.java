package com.orchestration.diag;

import com.orchestration.auth.AuthService;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.HexFormat;
import org.springframework.beans.factory.annotation.Value;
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
  private final BurpHistoryService service;
  private final AuthService auth;
  private final UUID ownerId;
  BurpHistoryController(BurpHistoryService service, AuthService auth, @Value("${app.diag.evidence.owner-user-id:}") String owner) {
    this.service=service; this.auth=auth; ownerId=owner.isBlank()?null:UUID.fromString(owner);
  }
  @PostMapping(value="/sources",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
  UploadResponse upload(@RequestParam("file") MultipartFile file, @AuthenticationPrincipal AuthService.UserProfile principal,
      @CookieValue(value=COOKIE,required=false) String token) throws IOException {
    UUID user=authorized(principal,token);
    if(file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"파일이 비어 있습니다.");
    Path temp=Files.createTempFile("burp-history-", ".xml");
    BurpHistorySource source=null;
    try {
      MessageDigest digest; try { digest=MessageDigest.getInstance("SHA-256"); } catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
      try(InputStream in=new DigestInputStream(file.getInputStream(),digest); OutputStream out=Files.newOutputStream(temp)){in.transferTo(out);}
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
      @RequestParam(required=false) UUID sourceId,@RequestParam(required=false) String q,@RequestParam(required=false) String sort,
      @AuthenticationPrincipal AuthService.UserProfile principal,@CookieValue(value=COOKIE,required=false) String token) {
    return service.search(authorized(principal,token),page,size,host,method,status,mime,extension,protocol,sourceId,q,sort).map(ItemResponse::from);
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
  private UUID authorized(AuthService.UserProfile principal,String token) {
    if(principal==null&&(token==null||token.isBlank())) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"인증이 필요합니다.");
    AuthService.UserProfile user=principal!=null?principal:auth.validate(token).orElse(null);
    if(user==null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"인증이 필요합니다.");
    UUID id=UUID.fromString(user.id()); if(ownerId==null||!ownerId.equals(id)) throw new ResponseStatusException(HttpStatus.FORBIDDEN); return id;
  }
  record UploadResponse(UUID id,String status) {}
  record SourceResponse(UUID id,String originalFilename,String status,int itemCount,String errorMessage,long sizeBytes,java.time.Instant uploadedAt,java.time.Instant completedAt) {
    static SourceResponse from(BurpHistorySource s){return new SourceResponse(s.getId(),s.getOriginalFilename(),s.getStatus(),s.getItemCount(),s.getErrorMessage(),s.getSizeBytes(),s.getUploadedAt(),s.getCompletedAt());}
  }
  record ItemResponse(UUID id,UUID sourceId,String host,String method,String url,String path,boolean hasParams,String statusCode,
      Long responseLength,String mimeType,String extension,String protocol,String ip,String comment,String capturedAt,Long requestSize,Long responseSize) {
    static ItemResponse from(BurpHistoryItem i){return new ItemResponse(i.getId(),i.getSourceId(),i.getHost(),i.getMethod(),i.getUrl(),i.getPath(),i.isHasParams(),i.getStatusCode(),i.getResponseLength(),i.getMimeType(),i.getExtension(),i.getProtocol(),i.getIp(),i.getComment(),i.getCapturedAt(),i.getRequestSize(),i.getResponseSize());}
  }
}
