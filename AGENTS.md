# AGENTS.md — AI_Ochestration 공통 진입점

이 파일은 Claude Code, Codex CLI, Gemini CLI 등 **어떤 AI 세션이 이 저장소를 열든** 가장 먼저 읽는 문서다. 세부 내용은 중복 저장하지 않고 `.agents/` 밑의 문서들로 분리해 둔다 — 여기서는 "뭘 먼저 읽어야 하는가"만 정리한다.

## 가장 먼저 확인할 규칙 (절대 규칙)

**거래/코인/주식 전략 로직, 백테스트, 거래 봇 컨테이너 정의, 시장 데이터는 이 저장소(AI_Ochestration)에 절대 두지 않는다.** 전부 리눅스 서버의 별도 저장소 `/home/noroot/CODE/Coin_Trade`에서만 다룬다. 이 저장소는 사이트(보안 진단 도구 + 오피스 대시보드 + 트레이딩 **상태 조회** 대시보드) 전용이다. 전체 맥락은 [CLAUDE.md](CLAUDE.md)의 "⚠️ 거래·연구는 이 저장소의 일이 아니다" 섹션을 반드시 먼저 읽을 것 — 이 규칙을 어기면 안 된다.

## 세션 시작 시 읽는 순서

1. 이 파일 (AGENTS.md)
2. [`.agents/STATUS.md`](.agents/STATUS.md) — 지금 뭐가 돌아가고 있고 뭐가 미해결인지
3. [`.agents/HANDOFF.md`](.agents/HANDOFF.md) — 바로 전 세션이 남긴 인수인계 메모
4. 작업 범위에 맞는 문서를 추가로:
   - 전체 배경/목적 → [`.agents/CONTEXT.md`](.agents/CONTEXT.md)
   - 코드 구조/스택 → [`.agents/ARCHITECTURE.md`](.agents/ARCHITECTURE.md)
   - 서버 접속/배포/운영 → [`.agents/INFRA.md`](.agents/INFRA.md)
   - 개발·테스트·커밋 절차 → [`.agents/WORKFLOW.md`](.agents/WORKFLOW.md)
   - "왜 이렇게 했는지" 과거 결정 → [`.agents/DECISIONS.md`](.agents/DECISIONS.md)
   - 할 일 목록 → [`.agents/TASKS.md`](.agents/TASKS.md)
   - 과거 장애/버그와 해결법 → [`.agents/TROUBLESHOOTING.md`](.agents/TROUBLESHOOTING.md)

에이전트별 추가 지침:
- Claude Code: [CLAUDE.md](CLAUDE.md) (인프라 상세, Cloudflare, 인증 쿠키, 자동배포 스크립트 등 이 저장소에 특화된 긴 설명이 이미 있다 — 안 지우고 그대로 유지, 이 AGENTS.md는 그걸 대체하지 않는다)
- Gemini CLI: [GEMINI.md](GEMINI.md) (이 파일로 위임)
- Codex CLI: 이 AGENTS.md를 기본으로 읽는다(OpenAI AGENTS.md 관례)

## 작업 중 지켜야 하는 공통 규칙

1. **작업 시작 시** `.agents/STATUS.md` 맨 위에 새 항목을 추가한다(기존 항목은 지우지 않고 그 위에 덧붙인다). 최소 템플릿:
   ```
   ## <날짜> (<에이전트/세션 이름>)
   **작업 중: <한 줄 요약>** — 시작 시점 HEAD `<sha>`.
   ```
2. **작업 상태가 바뀔 때마다**(완료, 막힘, 범위 변경 등) 그 즉시 관련 문서(`STATUS.md`/`TASKS.md`/`HANDOFF.md`)를 갱신한다 — 작업을 다 끝낸 뒤 한 번에 몰아서 적지 않는다. 다음에 열어보는 에이전트가 이 대화를 몰라도 이어갈 수 있어야 한다.
3. **작업 종료 시** `STATUS.md`의 "작업 중" 줄을 완료/보류로 바꾸고, `TASKS.md`에 완료 항목으로 옮기고, 다음 세션이 바로 이어받을 수 있게 `HANDOFF.md`를 갱신한다(무엇을 했는지, 무엇이 남았는지, 검증했는지).
4. 다른 에이전트가 진행 중이라고 `STATUS.md`에 적어둔 작업을 임의로 덮어쓰지 않는다. 겹치면 먼저 `HANDOFF.md`에 질문을 남기고 사용자 확인을 기다린다. (실제로 2026-12-02에 Claude Code와 Codex 세션이 이 문서들을 동시에 편집한 적이 있다 — 그때도 서로 덮어쓰지 않고 위에 덧붙이는 방식으로 문제없이 병존했다.)
5. 비밀번호·API 키·SSH 개인키·토큰 등 실제 값은 **절대 이 문서들에 평문으로 쓰지 않는다** — 환경변수 이름, 위치, 가져오는 방법만 적는다. 실제 값이 필요하면 서버의 `.env`/Docker 환경변수에서 직접 조회한다.
6. "확인된 사실"과 "추정"을 구분해서 쓴다 — 특히 `DECISIONS.md`/`TROUBLESHOOTING.md`는 실측(로그, 쿼리 결과, 실제 커밋)에 기반한 내용만 "확인됨"으로 적는다.
7. 기존 코드/설정을 문서화 목적만으로 바꾸지 않는다. 이 AGENTS.md/.agents/ 체계는 **추가**이고, 기존 `CLAUDE.md`·`README.md`의 내용을 대체하거나 삭제하지 않는다.
8. 실제 코인/트레이딩 작업 요청이 들어오면(이 저장소 바깥 얘기라도) 먼저 1번 규칙을 재확인하고, Coin_Trade 저장소 쪽 세션(예: "리눅스 투자 세션")으로 넘긴다.

## 세션 간 통신에 대한 사실 확인 (추정 아님, 2026-12-02 갱신)

Open Agent Bridge(OAB)는 실제로 설치돼 있고, `.mcp.json`(저장소 루트, git 추적됨)으로 프로젝트 단위 MCP 서버로 등록됐다 — `~/.codex/config.toml`에 `[mcp_servers.open-agent-bridge]` 항목이 있어 Codex CLI는 바로 연결된다. Claude Code는 보안상 새 MCP 서버를 세션마다 수동 승인해야 해서 `claude mcp list`에 "Pending approval"로 뜰 수 있다 — 다음에 `claude`를 새로 띄울 때 승인하면 연결된다. `handoff` MCP도 Claude/Codex/Gemini 설정에 등록돼 있다. 다만 **OAB는 Gemini CLI를 지원하지 않는다** — 그래서 Gemini가 끼는 작업에서는 여전히 이 `.agents/` 문서 체계(파일로 적어두고 다음 세션이 읽는 방식)가 실질적인 "메시지 전달 수단"이다. Claude Code 자체의 세션 간 메시징(`ListAgents`/`SendMessage`)은 같은 머신에서 열린 다른 Claude Code 세션끼리만 된다. 자세한 건 [`.agents/HANDOFF.md`](.agents/HANDOFF.md).
