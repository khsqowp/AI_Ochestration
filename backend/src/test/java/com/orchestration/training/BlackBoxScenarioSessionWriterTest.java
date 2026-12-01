package com.orchestration.training;

import static org.assertj.core.api.Assertions.assertThat;

import com.orchestration.auth.AppUser;
import com.orchestration.auth.AppUserRepository;
import com.orchestration.auth.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

@DataJpaTest
@Import(BlackBoxScenarioSessionWriter.class)
@TestPropertySource(properties = {"spring.flyway.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
class BlackBoxScenarioSessionWriterTest {
  @Autowired AppUserRepository users;
  @Autowired BlackBoxScenarioSessionRepository sessions;
  @Autowired BlackBoxScenarioSessionWriter writer;

  @Test void atomicallyReusesTheFirstActiveSessionAfterConcurrentAiCreation() {
    AppUser owner=users.saveAndFlush(new AppUser("learner@example.test","Learner",Role.USER));
    BlackBoxAiSessionService.Created first=new BlackBoxAiSessionService.Created("첫 사건","설명","상태","시작 질문");
    BlackBoxAiSessionService.Created second=new BlackBoxAiSessionService.Created("중복 사건","다른 설명","다른 상태","다른 질문");

    BlackBoxScenarioSession saved=writer.saveIfNoActiveSession(owner.getId(),"API_SECURITY",first);
    BlackBoxScenarioSession reused=writer.saveIfNoActiveSession(owner.getId(),"API_SECURITY",second);

    assertThat(sessions.count()).isEqualTo(1);
    assertThat(reused.getId()).isEqualTo(saved.getId());
    assertThat(reused.getScenarioTitle()).isEqualTo("첫 사건");
  }
}
