package com.orchestration.training;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;

/** High #7 -- the learner's own message must survive an AI outage, not disappear along with the failed
 * reply it was supposed to receive. */
@ExtendWith(MockitoExtension.class)
class BlackBoxScenarioServiceTest {
  @Mock private BlackBoxScenarioSessionRepository sessions;
  @Mock private BlackBoxScenarioSessionWriter sessionWriter;
  @Mock private CompetencyAssessmentRepository assessments;
  @Mock private BlackBoxScenarioIntentResolver intents;
  @Mock private BlackBoxCoach coach;
  @Mock private BlackBoxConclusionEvaluator conclusionEvaluator;
  @Mock private BlackBoxCompletionJudge completionJudge;
  @Mock private BlackBoxAiSessionService aiSessions;
  @Mock private BlackBoxPatternAnalyzer patternAnalyzer;

  private BlackBoxScenarioService service() {
    return new BlackBoxScenarioService(sessions, sessionWriter, assessments, intents, coach, conclusionEvaluator, completionJudge, aiSessions, patternAnalyzer);
  }

  @Test
  void message_keepsTheLearnersMessage_whenTheAiReplyCallFails() {
    UUID ownerId = UUID.randomUUID();
    UUID sessionId = UUID.randomUUID();
    BlackBoxScenarioSession session = BlackBoxScenarioSession.startAi(ownerId, "API_SECURITY", "제목", "공개 개요", "{}", "첫 메시지");
    when(sessions.findByIdAndOwnerId(sessionId, ownerId)).thenReturn(Optional.of(session));
    when(aiSessions.reply(any(), any())).thenThrow(new IllegalStateException("훈련 AI 호출에 실패했습니다. 새 사건은 생성하지 않았습니다."));
    when(sessions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

    BlackBoxScenarioSession result = service().message(ownerId, sessionId, "여기 취약점이 있나요?");

    assertThat(result.getMessages()).anyMatch(entry -> entry.equals("USER::여기 취약점이 있나요?"));
    assertThat(result.getStatus()).isEqualTo(BlackBoxSessionStatus.ACTIVE);
    verify(sessions).save(session);
  }

  @Test
  void message_stillWorksNormally_whenTheAiReplySucceeds() {
    UUID ownerId = UUID.randomUUID();
    UUID sessionId = UUID.randomUUID();
    BlackBoxScenarioSession session = BlackBoxScenarioSession.startAi(ownerId, "API_SECURITY", "제목", "공개 개요", "{}", "첫 메시지");
    when(sessions.findByIdAndOwnerId(sessionId, ownerId)).thenReturn(Optional.of(session));
    when(aiSessions.reply(any(), any())).thenReturn(new BlackBoxAiSessionService.Reply("정상 답변", "{}", false, ""));
    when(sessions.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

    BlackBoxScenarioSession result = service().message(ownerId, sessionId, "질문");

    assertThat(result.getMessages()).anyMatch(entry -> entry.equals("USER::질문"));
    assertThat(result.getMessages()).anyMatch(entry -> entry.equals("COACH::정상 답변"));
  }

  @Test
  void history_asksTheRepositoryForOnlyTheRequestedPage_notTheEntireHistory() {
    // Medium #15 -- history() used to load every AI-generated session for the owner (findByOwnerId...()
    // returning a full List) and filter in memory. A learner with dozens of past sessions paid that cost
    // on every visit to the history tab even though the UI only ever showed the first handful.
    UUID ownerId = UUID.randomUUID();
    BlackBoxScenarioSession session = BlackBoxScenarioSession.startAi(ownerId, "API_SECURITY", "제목", "개요", "{}", "첫 메시지");
    when(sessions.findByOwnerIdAndAiGeneratedTrueOrderByStartedAtDesc(eq(ownerId), any(Pageable.class)))
        .thenReturn(List.of(session));

    List<BlackBoxScenarioSession> result = service().history(ownerId, 1, 10);

    assertThat(result).containsExactly(session);
    ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
    verify(sessions).findByOwnerIdAndAiGeneratedTrueOrderByStartedAtDesc(eq(ownerId), pageable.capture());
    assertThat(pageable.getValue().getPageNumber()).isEqualTo(1);
    assertThat(pageable.getValue().getPageSize()).isEqualTo(10);
  }

  @Test
  void startRecommended_reusesAnExistingSessionBeforeCallingAi() {
    UUID ownerId = UUID.randomUUID();
    BlackBoxScenarioSession existing = BlackBoxScenarioSession.startAi(ownerId, "API_SECURITY", "제목", "개요", "{}", "첫 메시지");
    when(sessions.findFirstByOwnerIdAndStatusAndAiGeneratedTrueOrderByStartedAtDesc(ownerId, BlackBoxSessionStatus.ACTIVE))
        .thenReturn(Optional.of(existing));

    BlackBoxScenarioSession result = service().startRecommended(ownerId, "API_SECURITY");

    assertThat(result).isSameAs(existing);
    org.mockito.Mockito.verifyNoInteractions(aiSessions, sessionWriter);
  }

  @Test
  void historyClampsInvalidPageAndOversizedPageSize() {
    UUID ownerId = UUID.randomUUID();
    when(sessions.findByOwnerIdAndAiGeneratedTrueOrderByStartedAtDesc(eq(ownerId), any(Pageable.class))).thenReturn(List.of());

    service().history(ownerId, -4, Integer.MAX_VALUE);

    ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
    verify(sessions).findByOwnerIdAndAiGeneratedTrueOrderByStartedAtDesc(eq(ownerId), pageable.capture());
    assertThat(pageable.getValue().getPageNumber()).isZero();
    assertThat(pageable.getValue().getPageSize()).isEqualTo(100);
  }
}
