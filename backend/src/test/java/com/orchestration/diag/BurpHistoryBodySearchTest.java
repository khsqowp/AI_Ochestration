package com.orchestration.diag;

import static org.mockito.Mockito.*;
import com.orchestration.files.FileProperties;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

class BurpHistoryBodySearchTest {
  @Test void trimsBodyQueryAndUsesTheExistingPagedMetadataSearch() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    when(items.findIdsByBodyText(anyString(),anyString())).thenReturn(List.of());
    when(items.findAll(any(org.springframework.data.jpa.domain.Specification.class),any(PageRequest.class)))
        .thenReturn(new PageImpl<>(List.of()));
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,"", "  needle phrase  ",false,null);

    verify(items).findIdsByBodyText(anyString(),eq("needle phrase"));
    verify(items).findAll(any(org.springframework.data.jpa.domain.Specification.class),any(PageRequest.class));
  }

  @Test void ignoresBlankBodyQuery() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    when(items.findAll(any(org.springframework.data.jpa.domain.Specification.class),any(PageRequest.class)))
        .thenReturn(new PageImpl<>(List.of()));
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,null,"  ",false,null);

    verify(items,never()).findIdsByBodyText(anyString(),anyString());
  }

  @Test void ignoresBodyQueryMadeOnlyOfQuotes() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    when(items.findAll(any(org.springframework.data.jpa.domain.Specification.class),any(PageRequest.class)))
        .thenReturn(new PageImpl<>(List.of()));
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,null,"\"\"\"",false,null);

    verify(items,never()).findIdsByBodyText(anyString(),anyString());
  }
}
