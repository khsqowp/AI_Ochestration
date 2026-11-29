package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import com.orchestration.auth.AuthService;
import com.orchestration.auth.Role;
import java.util.UUID;
import java.nio.file.*;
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
  @Test void chunkEndpointsReassembleOriginalBytes(@TempDir Path dir) throws Exception {
    UUID owner=UUID.randomUUID();
    BurpHistorySource source=BurpHistorySource.uploading("history.xml",7,owner);
    UUID id=source.getId();
    AuthService.UserProfile principal=new AuthService.UserProfile(owner.toString(),"owner@example.test","Owner",Role.USER);
    BurpHistoryService service=mock(BurpHistoryService.class);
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
}
