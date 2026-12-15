package com.orchestration.diag;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.orchestration.files.FileProperties;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.repository.Query;

class BurpHistoryBodySearchTest {
  @Test void trimsBodyQueryAndUsesTheExistingPagedMetadataSearch() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    when(items.findIdsByBodyText(anyString(),anyString())).thenReturn(List.of());
    when(items.findBy(any(org.springframework.data.jpa.domain.Specification.class),any()))
        .thenReturn(new PageImpl<>(List.of()));
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,"", "  needle phrase  ",false,null);

    verify(items).findIdsByBodyText(anyString(),eq("needle phrase"));
    verify(items).findBy(any(org.springframework.data.jpa.domain.Specification.class),any());
  }

  @Test void ignoresBlankBodyQuery() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    when(items.findBy(any(org.springframework.data.jpa.domain.Specification.class),any()))
        .thenReturn(new PageImpl<>(List.of()));
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,null,"  ",false,null);

    verify(items,never()).findIdsByBodyText(anyString(),anyString());
  }

  @Test void ignoresBodyQueryMadeOnlyOfQuotes() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    when(items.findBy(any(org.springframework.data.jpa.domain.Specification.class),any()))
        .thenReturn(new PageImpl<>(List.of()));
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,null,"\"\"\"",false,null);

    verify(items,never()).findIdsByBodyText(anyString(),anyString());
  }

  @Test void bodySearchIdLookupIsCappedAtTheSameLimitAsMetadataSearch() throws Exception {
    String body=BurpHistoryItemRepository.class.getMethod("findIdsByBodyText",String.class,String.class).getAnnotation(Query.class).value();
    String text=BurpHistoryItemRepository.class.getMethod("findIdsByText",String.class,String.class).getAnnotation(Query.class).value();
    assertTrue(body.endsWith("LIMIT 20000"),body);
    assertTrue(text.endsWith("LIMIT 20000"),text);
  }

  @Test void listRowProjectionOmitsBodyText() {
    assertTrue(java.util.Arrays.stream(BurpHistoryService.ItemRow.class.getRecordComponents())
        .noneMatch(c -> c.getName().equals("bodyText")));
  }
}
