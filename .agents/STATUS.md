# STATUS — 현재 상태

> 세션 시작/종료 시 이 파일을 갱신한다. 맨 위가 최신.

## 2026-12-02 (Claude Code, 세션 `session_01LFUUCj545LsqyQAK6vZK5F`)

**작업 중 (없음, 방금 완료)** — HEAD는 `ca7aaba`. `git status`에 두 가지가 남아있을 수 있는데 둘 다 의도된 것이다: (1) 이 `.agents/`+`AGENTS.md`+`GEMINI.md`+`CLAUDE.md` 문서화 작업 자체(다음 커밋으로 올라갈 것), (2) `inbox/archive_ochestration/.gitkeep` 등 3개 파일 삭제 — 이건 이 세션이 시작하기 전부터 이미 있던, 이 작업과 무관한 미해결 변경이다(건드리지 않고 그대로 둠, 왜 삭제됐는지 불명 — 다음 세션이 확인해도 됨).

### 이번 세션에서 완료 (검증+배포 확인됨)
- 미장 로테이션을 EM10 / VOLREG-R1 두 라이브 페이지로 분리(`c1674af`). **EM10은 백엔드 라이브 러너가 아직 없음** — 사용자가 Coin_Trade 쪽 세션에 직접 승인해야 진행(아래 TASKS.md).
- 스마트 디코더 등 확대 시 입력창 눌리는 버그 수정(`7237b24`).
- 트레이딩 `/state` 응답 과다 payload 문제 조사 → 홈 대시보드용 `/summary` 엔드포인트 추가 + `/state` 응답 history 배열 trim(`a6d7482`, `93d91ce`).
- "웹 헤더 보안 점검" Bambda 빌더 신규 치트시트 도구(`9b65e7b`).
- (다른 세션이 이 사이 진행한 것: 대시보드 업데이트 권한 필터, 외부 검색 쿼리 빌더, Burp History 컬럼 개선, JS 파서 버그 수정, CTF 캘린더 자동 동기화 feature — `b8f6f24`까지)
- **CTF 캘린더 수집 완전 복구** — 3단 버그(스케줄러 스레드 고갈, Dreamhack 파싱 방식, MySQL ENUM 미반영) 전부 수정, 서버에서 직접 CTFtime 50건 수집 확인(`f295ee7`, `5999fee`, `3bf723a`, `6a3cdb0`). 상세는 `TROUBLESHOOTING.md`.
- 웹훅 캐처를 진단 페이지 바로가기로 노출(기존 공개 라우트/권한은 그대로 유지) + 로그인 시 1회성 업데이트 팝업 시스템 신규 구축(`ca7aaba`).
- **이 AGENTS.md/.agents/ 문서 체계 자체**(이 커밋이 아직 git에 없을 수 있음 — `git status`로 확인).

### 알려진 미해결/열어둔 것
- EM10 라이브 러너 미구축 (사용자 승인 대기, Coin_Trade 쪽 세션 작업).
- 백엔드에 `@SpringBootTest` 통합 테스트가 0개 — 스키마 정합성 버그(ENUM 사례)가 `mvn test`로 안 걸러짐. 구조적 공백, 아직 안 고침.
- `.claude/worktrees/agent-*` 밑에 과거 서브에이전트가 남긴 디렉터리 다수(오래된 `DashboardUpdates.tsx` 복사본 등) — 정리 안 됨, 저장소 루트에서 `git status`엔 안 잡히지만(별도 gitignore 범위 추정) 디스크 정리는 아직 안 함.
- `frontend/public/product-updates.generated.json` — 2026-11-23에 한 번 수동으로 쓰여진 뒤 생성기 스크립트가 저장소에 없음(죽은 산출물에 가까움), `DashboardUpdates.tsx`가 여전히 merge해서 쓰고는 있음. 지우거나 생성기를 만들거나 결정 필요 — 아직 안 건드림.

## 과거 체크포인트 (요약, 세부는 git log)
- 2026-11 중: Burp History 서버 모드, 중복제거, FULLTEXT 검색, Bambda 필터 등 대규모 기능 추가.
- 2026-11-28: 트레이딩 전면 리눅스 서버 이전, Mac에서 Coin_Trade 완전 제거.
- 2026-11-12: 자동배포(pull 방식 cron) 구축.
- 2026-11-11: 운영 서버 Mac→linuxserver 이전.
