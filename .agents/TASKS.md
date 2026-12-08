# TASKS — 할 일

## 완료 (최근, 날짜순)
- [x] 로컬 NVD/CPE mirror 조회 도구 추가: 인증 API, SQLite read-only per-call 조회, popularity 기반 후보 랭킹, exact/wildcard 버전 상태 구분, OCR/다중 입력 UI·진단 타일·업데이트 로그 (2026-12-08; JDK 21 전체 Maven 409건 통과, `npm run build` 성공, UI 시각 검증 미수행; 로컬 커밋, 푸시/배포 없음)
- [x] Burp History 백엔드 Antigravity 리뷰 finding 7건 수정: attempted 상태 영구화/V26, ID 기반 managed 배치 백필, comment 보존, 본문 검색 2,000건 제한·예외 처리, 10 MiB 읽기 가드, 5 GiB 문구, quote-only 검색 무시 (2026-12-04; 전체 Maven 396건 통과, 요청 Burp History 6개 클래스 통과, diff check 통과; MySQL 마이그레이션 미실행, 커밋/푸시 안 함)
- [x] Burp History 뷰어(`burp-history-viewer.html`) 코드 리뷰 발견 사항 10건 수정: #1 XSS sandbox wrapper, #2 curl 이스케이프/인용, #3 XML base64/이스케이프/최신 메모, #5 바이너리 그룹화 충돌, #6 editNote 버블링, #7 그룹화 페이지 리셋, #8 CSV 페이지·그룹 반영, #9 서버 모드 무효 필터 리로드/dirty 가드, #15 `_responseHash` IndexedDB 제외, #16 메모/하이라이트 후 필터 즉시 재적용 (2026-12-04; `<script>` 구문 파싱, `/bin/sh` curl 왕복, 20KB base64 왕복, `git diff --check` 통과, 커밋/푸시 안 함)
- [x] Burp History 중단 UPLOADING을 30분 후 정리하고 cleanup cron을 10분 간격으로 변경; PARSING 6시간 유지 (2026-12-04; 지정 테스트 10건 통과, diff check 통과, 커밋/푸시 안 함)
- [x] Burp History 본문 원본 저장을 10 MiB로 제한하고 초과 본문의 SHA-256 ref/크기/body_text는 유지 (2026-12-04; 지정 테스트 5개 파일 통과, 커밋/푸시 안 함)
- [x] Burp History 뷰어에서 동일 응답 요청을 로컬/서버 표시 그룹으로 접고 펼침 (2026-12-04; API responseBodyRef 노출, 지정 테스트 12건·node --check·15개 컬럼 확인; 브라우저 확인은 사용자 수행)
- [x] Burp History 기존 blob에서 body_text를 ApplicationReady 후 비동기 백필 (2026-12-03; 지정 테스트 7개 파일 통과, git diff --check 통과; 운영 서버 미확인)
- [x] Burp History 정적 HTML 뷰어 기능 확장: 15개 컬럼, 로컬 지연 Title/Cookies, Notes/하이라이트, 필터 모달, context menu, Headers 보기, XML/CSV 내보내기 (2026-12-03; `node --check`, DOM ID/15컬럼 검사, `git diff --check` 통과; 브라우저 실동작 미검증)
- [x] Burp History item Notes/하이라이트 PATCH API 및 `hasNote`/`hasHighlight` 검색 필터 추가 (2026-12-03; 지정 테스트 20개 통과, 커밋/푸시 안 함)
- [x] Clickjacking PoC를 가시 iframe 삽입 확인으로 수정하고 URL 검증·설명·테스트 보강 (2026-12-03; Vitest 112개 통과, TypeScript 통과)
- [x] 보안·로직 다중 에이전트 감사 및 확인된 자원 제한/트랜잭션 경합 수정 (`59b318b`, 2026-12-02; 4명 독립 점검 두 차례, 단위 테스트/설정 검증 완료)
- [x] 미장 로테이션 EM10/VOLREG-R1 라이브 페이지 분리 (2026-11-30)
- [x] 디코더류 확대 시 입력창 눌림 버그 수정 (2026-11-30)
- [x] 트레이딩 대시보드 payload 경량화(summary 엔드포인트 + history trim) (2026-11-30)
- [x] 웹 헤더 보안 점검 Bambda 빌더 (2026-11-30)
- [x] CTF 캘린더 자동 수집 기능 추가 (다른 세션, 2026-11-30~12-01)
- [x] CTF 캘린더 수집 버그 3종 전부 해결 — 실제 50건 수집 확인 (2026-12-02)
- [x] 웹훅 캐처 진단 페이지 바로가기 추가 (2026-12-02)
- [x] 로그인 1회성 업데이트 팝업 시스템 (2026-12-02)
- [x] AGENTS.md / GEMINI.md / .agents/* 공통 컨텍스트 체계 구축 (2026-12-02)
- [x] `.claude/worktrees/agent-*` 9개 정리 (2026-12-02, Claude Code) — 각각 `git worktree list`/`git log main..<branch>`로 main 대비 커밋 0개, 업커밋 변경 없음(`frontend/node_modules` 미추적 디렉터리 하나뿐) 확인 후 `git worktree remove --force` + `git branch -D`로 제거. **`/Users/user/orca/workspaces/Ochestration/{chimaera,finback,humpback}` worktree 3개는 건드리지 않음** — 다른 도구(Orca)가 쓰는 활성 워크트리로 보여 이번 정리 대상 밖.
- [x] CLAUDE.md Cloudflare 계정 이메일 평문 제거, 안전한 참조 문구로 교체 (2026-12-02) — git에는 `219d624`부터 남아있고, 이력 재작성은 하지 않음(사용자 지시대로).
- [x] Open Agent Bridge + Handoff MCP 연동 상태 확인 및 프로젝트 단위 연결 (2026-12-02) — 상세는 `HANDOFF.md`의 최신 항목.

## 진행 중
(없음 — 위 항목들 전부 완료. **단, 이 파일을 거의 동시에 Codex 세션도 편집 중이었다** — 항목 1번 보안감사 관련 줄은 Codex가 추가한 것, 지우지 않고 보존함.)

## 예정/대기 (우선순위 순)

1. **보안감사 잔여 운영 확인** (Codex 세션이 2026-12-02에 추가) — 다음에 서버 운영 점검을 별도로 승인받아 수행할 때 MySQL V20 적용, Nginx 런타임 문법/실행 상태, 운영 `AUTH_ENABLED`, Cloudflare 전달 IP 헤더 신뢰 범위, Telegram 토큰 재발급 여부를 비밀값 출력 없이 확인. 2026-12-02 감사는 로컬 코드·테스트까지만 했고 이 운영 증거는 확보하지 않았다.
2. **EM10 라이브 러너 구축** — 차단 요인: 사용자가 직접 "리눅스 투자 세션"(Coin_Trade 쪽)에 승인해야 함. Ochestration 쪽에서는 `Em10StateController`/`Em10State`가 이미 있고 상태 파일 스키마만 맞으면 바로 연결됨. **이 저장소에서 할 일 아님** — Coin_Trade 저장소 세션이 할 일, 여기선 승인 떨어지면 컨트롤러 스키마 맞춰주는 정도. 2026-12-02 재확인: `Em10StateController`/`Em10State`는 있지만 상태 파일 자체가 없어 빈 화면으로 표시됨(실측), 리눅스 서버 쪽 러너 코드가 아직 없다는 뜻 — 잔여 작업은 전부 Coin_Trade 저장소 쪽.
3. **백엔드 통합 테스트 공백 메우기** — `@SpringBootTest` 기반으로 최소한 Flyway 마이그레이션 + 엔티티 정합성을 검증하는 테스트 몇 개 추가 검토. 현재 테스트 설계가 단위 테스트 중심이라 ENUM 불일치 같은 운영 DB 스키마 버그를 놓칠 수 있다. 사용자에게 먼저 제안하고 승인받을 것(새 테스트 인프라 추가라 범위가 작지 않음).
4. **`product-updates.generated.json` 처리** — 확인 결과(2026-12-02, 정정): `frontend/public/product-updates.generated.json`은 **`.gitignore:14`에 명시적으로 git 추적 제외돼 있다**(`git ls-files`/`git log`로 이 경로 이력 전혀 없음 확인) — 즉 이 Mac 로컬에만 있는 1회성 산출물이고, 운영 서버 배포본에는 아예 존재하지 않을 가능성이 높다(`DashboardUpdates.tsx`의 fetch가 운영에서는 404로 조용히 실패하고 `.catch`로 무시될 뿐). 생성기 스크립트도 `frontend/scripts/`에 없음 — 즉 "git 관리 필요성"은 없고(원래부터 관리 대상이 아님), 이 로컬 파일을 지우거나 생성기를 새로 만들지는 사용자 결정 필요.
5. **Claude Code의 open-agent-bridge MCP 승인** — `.mcp.json`은 이미 작성해서 커밋했고 Codex 쪽은 바로 연결됐지만, Claude Code는 보안상 새 MCP 서버를 세션마다 수동 승인해야 한다(`claude mcp list`에 "⏸ Pending approval"로 표시됨) — 다음에 `claude`를 새로 띄우면 승인 프롬프트가 뜰 것, 사용자가 승인해야 완료.

## 백로그 (나중, 급하지 않음)
- README.md가 일부 stale(미장 로테이션을 EM10/VOLREG-R1로 안 쪼갠 시점 설명 등) — `.agents/ARCHITECTURE.md`가 최신 기준이니 README도 맞춰서 갱신하면 좋음, 급하지 않음.
