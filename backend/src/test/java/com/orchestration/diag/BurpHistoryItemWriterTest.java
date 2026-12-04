package com.orchestration.diag;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.files.FileProperties;
import jakarta.persistence.EntityManager;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;

@DataJpaTest
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BurpHistoryItemWriterTest {
  @Autowired BurpHistoryItemRepository items;
  @Autowired BurpHistorySourceRepository sources;
  @Autowired EntityManager entityManager;

  @Test void savesRepeatedDedupeKeyAsLatestRecord() {
    UUID user=UUID.randomUUID();
    BurpHistorySource first=sources.saveAndFlush(new BurpHistorySource("one.xml","a".repeat(64),1,user));
    BurpHistorySource second=sources.saveAndFlush(new BurpHistorySource("two.xml","b".repeat(64),1,user));
    BurpHistoryItemWriter writer=new BurpHistoryItemWriter(items,entityManager);
    writer.save(java.util.List.of(item(first,user,"same-key","old.example","GET")));
    writer.save(java.util.List.of(item(second,user,"same-key","new.example","POST")));

    var saved=items.findByUploadedByUserIdAndDedupeKeyIn(user,java.util.List.of("same-key"));
    assertThat(saved).hasSize(1);
    assertThat(saved.get(0).getSourceId()).isEqualTo(second.getId());
    assertThat(saved.get(0).getHost()).isEqualTo("new.example");
    assertThat(saved.get(0).getMethod()).isEqualTo("POST");
  }

  @Test void preservesExistingCommentAndHighlightWhenReplacingSameKey() {
    UUID user=UUID.randomUUID();
    BurpHistorySource source=sources.saveAndFlush(new BurpHistorySource("annotated.xml","f".repeat(64),1,user));
    BurpHistoryItem existing=item(source,user,"annotated-key","old.example","GET");
    existing.setComment("keep this note"); existing.setHighlightColor("purple");
    items.saveAndFlush(existing);
    BurpHistoryItem replacement=item(source,user,"annotated-key","new.example","POST");

    new BurpHistoryItemWriter(items,entityManager).save(java.util.List.of(replacement));

    var saved=items.findByUploadedByUserIdAndDedupeKeyIn(user,java.util.List.of("annotated-key")).get(0);
    assertThat(saved.getComment()).isEqualTo("keep this note");
    assertThat(saved.getHighlightColor()).isEqualTo("purple");
    assertThat(saved.getHost()).isEqualTo("new.example");
  }

  private BurpHistoryItem item(BurpHistorySource source,UUID user,String key,String host,String method) {
    return new BurpHistoryItem(source.getId(),user,key,host,method,"https://"+host,"/",false,"200",1L,"text/html","html","https",null,null,"2026-01-01",null,null,0L,1L);
  }
}
