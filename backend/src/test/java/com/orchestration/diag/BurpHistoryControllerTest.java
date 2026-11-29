package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import com.orchestration.auth.AuthService;
import com.orchestration.auth.Role;
import java.util.UUID;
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
}
