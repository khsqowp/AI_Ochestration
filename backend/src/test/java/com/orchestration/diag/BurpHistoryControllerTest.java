package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import com.orchestration.auth.AuthService;
import com.orchestration.auth.Role;
import java.util.UUID;
import java.nio.file.*;
import java.util.concurrent.locks.Lock;
import java.util.concurrent.locks.ReentrantLock;
import static org.mockito.Mockito.*;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class BurpHistoryControllerTest {
  @Test void rejectsAuthenticatedNonOwner() {
    UUID owner=UUID.randomUUID(); AuthService.UserProfile other=new AuthService.UserProfile(UUID.randomUUID().toString(),"other@example.test","Other", Role.USER);
    BurpHistoryController controller=new BurpHistoryController(null,null,owner.toString());
    ResponseStatusException error=assertThrows(ResponseStatusException.class,()->controller.sources(other,null));
    assertEquals(403,error.getStatusCode().value());
  }
  @Test void rejectsMissingAuthentication() {
    BurpHistoryController controller=new BurpHistoryController(null,null,UUID.randomUUID().toString());
    ResponseStatusException error=assertThrows(ResponseStatusException.class,()->controller.sources(null,null));
    assertEquals(401,error.getStatusCode().value());
  }

  @Test void patchReturnsUpdatedAnnotation() {
    UUID owner=UUID.randomUUID(); UUID id=UUID.randomUUID();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistoryItem item=new BurpHistoryItem(UUID.randomUUID(),owner,"key","example.test","GET","https://example.test/","/",false,null,null,null,null,null,null,"review",null,null,null,null,null);
    item.setHighlightColor("blue");
    BurpHistoryService service=mock(BurpHistoryService.class);
    when(service.updateAnnotation(id,owner,"review","blue")).thenReturn(item);
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());

    BurpHistoryController.ItemResponse response=controller.updateItem(id,new BurpHistoryController.UpdateItemRequest("review","blue"),principal,null);

    assertEquals("review",response.comment());
    assertEquals("blue",response.highlightColor());
    verify(service).updateAnnotation(id,owner,"review","blue");
  }

  @Test void patchForAnotherUsersItemReturnsNotFound() {
    UUID owner=UUID.randomUUID(); UUID id=UUID.randomUUID();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistoryService service=mock(BurpHistoryService.class);
    when(service.updateAnnotation(id,owner,null,"red")).thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.NOT_FOUND));
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());

    ResponseStatusException error=assertThrows(ResponseStatusException.class,()->controller.updateItem(id,new BurpHistoryController.UpdateItemRequest(null,"red"),principal,null));

    assertEquals(404,error.getStatusCode().value());
  }
  @Test void chunkEndpointsReassembleOriginalBytes(@TempDir Path dir) throws Exception {
    UUID owner=UUID.randomUUID();
    BurpHistorySource source=BurpHistorySource.uploading("history.xml",7,owner);
    UUID id=source.getId();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistoryService service=mock(BurpHistoryService.class);
    stubSourceGuard(service);
    Path chunks=dir.resolve("chunks"); when(service.uploadDirectory(id)).thenReturn(chunks);
    when(service.createUploading("history.xml",7,owner)).thenReturn(source);
    when(service.source(id,owner)).thenReturn(source);
    when(service.beginParsing(eq(id),eq(owner),anyString())).thenReturn(source);
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());
    byte[] original={0,1,2,3,4,5,6};
    controller.startUpload(new BurpHistoryController.StartUploadRequest("history.xml",original.length),principal,null);
    controller.uploadChunk(id,0,new byte[]{0,1,2},principal,null);
    controller.uploadChunk(id,1,new byte[]{3,4,5,6},principal,null);
    controller.completeUpload(id,new BurpHistoryController.CompleteUploadRequest(2),principal,null);
    org.mockito.ArgumentCaptor<String> path=org.mockito.ArgumentCaptor.forClass(String.class);
    verify(service).parseAsync(eq(id),path.capture());
    assertArrayEquals(original,Files.readAllBytes(Path.of(path.getValue())));
    Files.deleteIfExists(Path.of(path.getValue()));
  }

  @Test void rejectsDeclaredUploadAboveTheHardLimitBeforeCreatingARecord() {
    UUID owner=UUID.randomUUID();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistoryService service=mock(BurpHistoryService.class);
    stubSourceGuard(service);
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());
    ResponseStatusException error=assertThrows(ResponseStatusException.class,()->controller.startUpload(
        new BurpHistoryController.StartUploadRequest("huge.xml",BurpHistoryService.MAX_UPLOAD_BYTES+1),principal,null));
    assertEquals(413,error.getStatusCode().value());
    verifyNoInteractions(service);
  }

  @Test void rejectsChunkBytesThatWouldExceedDeclaredTotal(@TempDir Path dir) throws Exception {
    UUID owner=UUID.randomUUID(); UUID id=UUID.randomUUID();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistorySource source=BurpHistorySource.uploading("small.xml",4,owner);
    BurpHistoryService service=mock(BurpHistoryService.class);
    stubSourceGuard(service);
    Path chunks=dir.resolve("chunks"); Files.createDirectories(chunks); Files.write(chunks.resolve("chunk-0"),new byte[]{1,2,3});
    when(service.source(id,owner)).thenReturn(source);
    when(service.uploadDirectory(id)).thenReturn(chunks);
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());
    ResponseStatusException error=assertThrows(ResponseStatusException.class,()->controller.uploadChunk(id,1,new byte[]{4,5},principal,null));
    assertEquals(400,error.getStatusCode().value());
    assertFalse(Files.exists(chunks.resolve("chunk-1")));
  }

  @Test void rejectsMismatchedChunkTotalAndMarksUploadFailed(@TempDir Path dir) throws Exception {
    UUID owner=UUID.randomUUID(); UUID id=UUID.randomUUID();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistorySource source=BurpHistorySource.uploading("small.xml",4,owner);
    BurpHistoryService service=mock(BurpHistoryService.class);
    stubSourceGuard(service);
    Path chunks=dir.resolve("chunks"); Files.createDirectories(chunks); Files.write(chunks.resolve("chunk-0"),new byte[]{1,2,3});
    when(service.source(id,owner)).thenReturn(source);
    when(service.uploadDirectory(id)).thenReturn(chunks);
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());
    ResponseStatusException error=assertThrows(ResponseStatusException.class,()->controller.completeUpload(id,new BurpHistoryController.CompleteUploadRequest(1),principal,null));
    assertEquals(400,error.getStatusCode().value());
    verify(service).failUploadingIfStillUploading(id,owner,"업로드 청크 합계가 선언한 크기와 다릅니다.");
    verify(service).deleteUploadDirectory(id);
  }

  @Test void losingConcurrentCompletionClaimDoesNotFailTheOtherRequest(@TempDir Path dir) throws Exception {
    UUID owner=UUID.randomUUID(); UUID id=UUID.randomUUID();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistorySource source=BurpHistorySource.uploading("small.xml",4,owner);
    BurpHistoryService service=mock(BurpHistoryService.class);
    stubSourceGuard(service);
    Path chunks=dir.resolve("chunks"); Files.createDirectories(chunks); Files.write(chunks.resolve("chunk-0"),new byte[]{1,2,3,4});
    when(service.uploadDirectory(id)).thenReturn(chunks);
    when(service.source(id,owner)).thenReturn(source);
    when(service.beginParsing(eq(id),eq(owner),anyString())).thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT));
    BurpHistoryController controller=new BurpHistoryController(service,null,owner.toString());

    assertThrows(ResponseStatusException.class,()->controller.completeUpload(id,new BurpHistoryController.CompleteUploadRequest(1),principal,null));

    verify(service,never()).failUploadingIfStillUploading(any(),any(),anyString());
    verify(service,never()).failParsingIfStillParsing(any(),any(),anyString());
  }

  private static void stubSourceGuard(BurpHistoryService service) {
    when(service.lockSourceOperation(any())).thenAnswer(invocation -> {
      Lock lock=new ReentrantLock();
      lock.lock();
      return lock;
    });
  }
}
