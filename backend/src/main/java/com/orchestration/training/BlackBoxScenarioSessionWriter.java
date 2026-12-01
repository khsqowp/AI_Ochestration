package com.orchestration.training;

import com.orchestration.auth.AppUserRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Keeps the active-session uniqueness check atomic without holding a database lock during an AI call. */
@Service
class BlackBoxScenarioSessionWriter {
  private final BlackBoxScenarioSessionRepository sessions;
  private final AppUserRepository users;

  BlackBoxScenarioSessionWriter(BlackBoxScenarioSessionRepository sessions, AppUserRepository users) {
    this.sessions=sessions;
    this.users=users;
  }

  @Transactional
  BlackBoxScenarioSession saveIfNoActiveSession(UUID ownerId, String skillCode, BlackBoxAiSessionService.Created created) {
    users.findByIdForUpdate(ownerId).orElseThrow(() -> new IllegalArgumentException("사용자를 찾을 수 없습니다."));
    return sessions.findFirstByOwnerIdAndStatusAndAiGeneratedTrueOrderByStartedAtDesc(ownerId, BlackBoxSessionStatus.ACTIVE)
        .orElseGet(() -> sessions.save(BlackBoxScenarioSession.startAi(ownerId, skillCode, created.title(), created.briefing(), created.privateState(), created.firstReply())));
  }
}
