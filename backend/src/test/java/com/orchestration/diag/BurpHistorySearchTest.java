package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import com.orchestration.files.FileProperties;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.server.ResponseStatusException;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BurpHistorySearchTest {
  @Autowired BurpHistoryItemRepository items;
  @Autowired BurpHistorySourceRepository sources;

  @Test void regexSearchMatchesMetadataAndRejectsInvalidPattern() {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(new BurpHistorySource("search.xml","a".repeat(64),1,user));
    items.saveAndFlush(item(source,user,"Api.Example.Test","https://Api.Example.Test/users"));
    items.saveAndFlush(item(source,user,"web.example.test","https://web.example.test/home"));
    items.saveAndFlush(item(source,user,"api%example.test","https://api%example.test/literal"));
    items.saveAndFlush(item(source,user,"api_example.test","https://api_example.test/literal"));
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    assertEquals(1,service.search(user,0,50,null,null,null,null,null,null,null,"^api[.]example[.]test$",true,null).getTotalElements());
    assertEquals(0,service.search(user,0,50,null,null,null,null,null,null,null,"^missing$",true,null).getTotalElements());
    assertEquals(1,service.search(user,0,50,null,null,null,null,null,null,null,"%",false,null).getTotalElements());
    assertEquals(1,service.search(user,0,50,null,null,null,null,null,null,null,"_",false,null).getTotalElements());
    ResponseStatusException error=assertThrows(ResponseStatusException.class,
        ()->service.search(user,0,50,null,null,null,null,null,null,null,"[",true,null));
    assertEquals(400,error.getStatusCode().value());
  }

  private BurpHistoryItem item(BurpHistorySource source,UUID user,String host,String url) {
    return new BurpHistoryItem(source.getId(),user,host+"|",host,"GET",url,"/",false,null,null,null,null,null,null,null,
        "2026-01-01",null,null,null,null);
  }
}
