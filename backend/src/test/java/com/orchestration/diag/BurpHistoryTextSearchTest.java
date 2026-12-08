package com.orchestration.diag;

import static org.mockito.Mockito.*;
import com.orchestration.files.FileProperties;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

class BurpHistoryTextSearchTest {
  private static BurpHistoryService serviceWith(BurpHistoryItemRepository items, BurpHistorySourceRepository sources) {
    when(items.findAll(any(org.springframework.data.jpa.domain.Specification.class),any(PageRequest.class)))
        .thenReturn(new PageImpl<>(List.of()));
    return new BurpHistoryService(sources,mock(BurpHistoryStorageGuardRepository.class),mock(com.orchestration.auth.AppUserRepository.class),items,null,new BurpHistorySourceStatusWriter(sources),new FileProperties("/tmp","",1));
  }

  @Test void usesTheFulltextIndexForLiteralSearchTermsOfTwoCharsOrMore() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    when(items.findIdsByText(anyString(),anyString())).thenReturn(List.of());
    BurpHistoryService service=serviceWith(items,sources);

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,"  login  ",false,null);

    verify(items).findIdsByText(anyString(),eq("login"));
  }

  @Test void fallsBackToLikeScanForSingleCharQueriesBelowTheNgramTokenSize() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=serviceWith(items,sources);

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,"a",false,null);

    verify(items,never()).findIdsByText(anyString(),anyString());
  }

  @Test void skipsTheFulltextIndexForRegexSearches() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=serviceWith(items,sources);

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,"^api.*$",true,null);

    verify(items,never()).findIdsByText(anyString(),anyString());
  }

  @Test void ignoresBlankQuery() {
    BurpHistoryItemRepository items=mock(BurpHistoryItemRepository.class);
    BurpHistorySourceRepository sources=mock(BurpHistorySourceRepository.class);
    BurpHistoryService service=serviceWith(items,sources);

    service.search(UUID.randomUUID(),0,10,null,null,null,null,null,null,null,"   ",false,null);

    verify(items,never()).findIdsByText(anyString(),anyString());
  }
}
