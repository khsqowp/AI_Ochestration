## 2026-12-08 (Codex, 로컬 CVE DB 조회)
**완료: 로컬 NVD/CPE DB 조회 진단 기능 구현** — 시작 시점 HEAD `3beb3b96aaaf2042da401aeea08835f9db0a039d`.
- 시작 전 clean `main`; 사용자 보고와 현재 diff로 `pom.xml`, `SecurityConfig.java`, `application.yml` 세 변경을 확인했다.
- 범위: SQLite read-only API/fixture 테스트, React 패널과 진단 타일, 업데이트 로그. 기존 StackCve는 수정하지 않으며 운영 서버·배포는 범위 밖.
- 백엔드: read-only SQLite JDBC, startup CPE index, exact/wildcard CVE 결과 구분, 인증 POST endpoint, 요청 검증과 25건/후보별 200건 cap, fixture 테스트 4건 추가.
- 프론트엔드: 반복 입력, OCR, 버전 blur 자동 행 추가와 명시적 추가 버튼, 결과 후보별 닫기, 진단 타일 및 2026-12-08 업데이트 기록. `stack-cve`는 수정하지 않았다.
- 검증: JDK 21로 전체 Maven 409건 통과(실패/오류/건너뜀 0), `npm run build` 성공, `git diff --check` 통과. 브라우저 시각 검증은 하지 않았다.
- 로컬 DB read-only count: `cpe_dict` 1,890,627행, `cve_cpe_criteria` 3,315,334행. 전달된 스키마와 다른 점은 발견하지 않았다. 배포/서버 설정은 하지 않았다.

## 2026-12-04 (Antigravity, Burp History 뷰어 프론트엔드 리뷰 수정)
**완료: `burp-history-viewer.html` 코드 리뷰 발견 사항 10건(#1, #2, #3, #5, #6, #7, #8, #9, #15, #16)을 수정했다** — 시작 시점 HEAD `d1401e3`.
- 대상 파일은 `frontend/public/diagnostics-fixtures/burp-history-viewer/burp-history-viewer.html` 단일 파일이며 `backend/`는 건드리지 않았다(다른 에이전트 동시 작업 중).
- 수정 요약: (#1) Show response in browser에 `sandbox=""` iframe wrapper blob 적용, (#2) `curlFromText` 셸 싱글쿼트 이스케이프(`'\\''`) 및 `-X` 메서드 인용, (#3) `itemXml()` 서버 모드 `escXmlAttr`/`escXmlText` + 청크 base64 인코딩 및 로컬 모드 `cloneNode` 기반 최신 `item.comment` 반영, (#5) `getItemResponseHash`에서 `displayOnly` 바이너리 응답은 `null` 반환, (#6) `editNote` input에 `mousedown`/`click` `stopPropagation` 추가, (#7) `groupDuplicates` 변경 시 로컬 `page=0` 리셋, (#8) CSV export에 현재 페이지 오프셋 및 그룹화/펼침 상태 반영, (#9) 서버 모드에서 로컬 전용 필터 비활성화·무효 리로드 제거 및 `filtersEnabled`/`hasNote`/`hasHighlight` 변경 시 `{submit:true}` 전달, (#15) `dbPutAll`/`loadText`에서 `_responseHash` 캐시 정리, (#16) `setHighlight`/`editNote` 후 활성 필터 즉시 재적용(`applyFilters` 및 서버 모드 조건부 `loadServerItems({force:true})`).
- 검증: `<script>` 블록 추출 후 `new Function()` 구문 파싱 통과, `curlFromText` 악성 페이로드(`'; rm -rf /; echo '`) `/bin/sh` 리터럴 왕복 검증 통과, `bytesToBase64` 20KB 바이너리 왕복 검증 통과, `sandbox=""` wrapper 확인, `git diff --check` 통과. 커밋/푸시하지 않았다.

## 2026-12-04 (Codex, Burp History 중단 업로드 자동 정리)
**완료: 끊긴 UPLOADING 자동 정리 cutoff를 30분, 실행 주기를 10분으로 단축했다** — 시작 시점 HEAD `2b56d99`.
- 시작 전 작업 트리는 깨끗했다. `PARSING` 6시간 cutoff와 업로드 주변 로직은 유지했다.
- 정리 테스트에 31분 경과 업로드 정리, 29분 업로드 보존, 31분 PARSING 보존을 추가/조정했다.
- 지정 Maven 테스트 `BurpHistoryUploadCleanupTest,BurpHistoryStorageGuardConcurrencyTest` 통과(9+1건, 실패/오류 0), `git diff --check` 통과. 커밋/푸시하지 않았다.

## 2026-12-04 (Codex, Burp History 중복 표시 그룹화)
**완료: 응답이 동일한 요청을 뷰어에서 표시용으로 그룹화했다** — 시작 시점 HEAD `a4283c6`.
- 시작 전 작업 트리에 변경이 없었다. Parser/Writer dedupe, 저장 데이터, 내보내기, 서버 조회 API는 변경하지 않는다.
- `ItemResponse`에 `responseBodyRef`를 노출했다. 로컬은 지연 32비트 응답 텍스트 해시, 서버는 저장된 body ref를 사용하며 응답 없는 요청은 각각 단독 행으로 유지한다. 그룹은 현재 로컬 목록/서버 페이지 안에서만 표시되며 펼치기 시 각 원본 항목을 개별 선택할 수 있다.
- 검증: 지정 Maven 테스트 12건 통과(Controller 9, Search 3), 추출 스크립트 `node --check`, `git diff --check`, 헤더 15개/순서 유지 확인. 브라우저 UI는 사용자가 직접 확인 예정.
- Parser/Writer, 저장 행, 내보내기, 조회 쿼리 및 시작 전 inbox 변경 상태에 손대지 않았다. 커밋/푸시하지 않았다.

# STATUS — 현재 상태

## 2026-12-04 (Codex, Burp History 백엔드 리뷰 수정)
**완료: Antigravity 리뷰의 Burp History 백엔드 7개 finding을 수정했다** — 시작 시점 HEAD `d1401e3`.
- V26 `body_text_attempted`, ID 기반 백필 배치/managed reload, 재업로드 주석 보존, 본문 검색 2,000건 상한과 예외 처리, 10 MiB 읽기 방어, 5 GiB 오류 문구, 따옴표 전용 검색 무시를 반영했다.
- 전체 Maven 테스트 396건 통과(실패/오류/건너뜀 0). 요청한 Burp History 테스트 6개 클래스도 모두 통과, `git diff --check` 통과. 실제 MySQL의 V26 적용은 확인하지 않았다.
- 프론트엔드는 수정하지 않았다. 별도 프론트엔드 리뷰 작업의 동시 변경은 보존했다. 커밋/푸시는 하지 않았다.

## 2026-12-04 (Codex, Burp History 큰 본문 원본 저장 제한)
**완료: 10 MiB 초과 본문은 해시/메타데이터를 유지하고 원본 blob 저장을 건너뛴다** — 시작 시점 HEAD `fa52beab64058632988f1e484a722c566a8bd5b9`.
- 시작 시 작업 트리는 깨끗했다. `BurpHistoryBodyStore`와 저장소 테스트만 변경하며 dedupe key, 기존 blob 정리, 커밋/푸시는 범위 밖이다.
- `MAX_STORED_BODY_BYTES=10 MiB`; 크기 초과 시 임시 파일만 삭제한다. content SHA-256 ref, 크기, 기존 텍스트 추출(최대 `TEXT_LIMIT`)은 유지한다.
- 다운로드 엔드포인트는 ref가 있어도 파일이 없으면 `NOT_FOUND`를 반환한다. 추가 변경하지 않았다.
- 지정 Maven 테스트 5개 파일 통과(종료 코드 0). 초과 본문 두 개의 상이한 ref/파일 부재/정확한 크기/텍스트 상한과 임계값 본문 저장을 테스트했다. 커밋/푸시하지 않았다.

## 2026-12-03 (Codex, Burp History body_text 백필)
**완료: 기존 Burp History blob에서 body_text를 서버 시작 후 비동기 백필한다** — 시작 시점 HEAD `a8caf58`.
- 시작 전 작업 트리에 `inbox/` 삭제 3건이 이미 있었으며 보존한다. 커밋/푸시는 하지 않는다.
- 범위: UTF-8 디코더, 누락 조회, 트랜잭션 배치 백필, ApplicationReady 비동기 실행, 관련 테스트.
- 변경: 서버 준비 이벤트 후 `burpHistoryExecutor`에서 실행하며, 500건씩 별도 `REQUIRES_NEW` 배치로 저장한다. malformed/missing blob은 빈 문자열로 저장하고 해당 기동에서 반복 처리 루프에 들어가지 않도록 처리했다.
- 검증: 지정된 Maven 테스트 7개 파일 통과, `git diff --check` 통과. H2/JPA 기반 테스트이며 운영 MySQL/서버는 확인하지 않았다.

## 2026-12-03 (Codex, Burp History 뷰어 UI 기능 확장)
**완료: 단일 HTML 뷰어에 요청한 15개 컬럼, 로컬/서버 주석·하이라이트·필터, 컨텍스트 메뉴, 내보내기를 추가했다** — 시작 시점 HEAD `43fbf2441e74b4b44ae1bccc1f39bbdcf6a0b34d`.
- 요청·응답 헤더 보기, 필터 설정 모달, CSV/XML 다운로드를 추가했다. 서버 목록의 Title/Cookies는 추가 본문 요청 없이 `—`로 표시한다.
- 백엔드 현재 구현에서 PATCH, `hasNote`/`hasHighlight`, `highlightColor` 계약을 확인해 연동했다.
- 검증: HTML에 15개 헤더, 중복 ID 없음, `$()` ID 참조 누락 없음, `node --check` 통과, `git diff --check` 통과. 실제 브라우저 상호작용은 검증하지 않았다.
- 시작 전에 있던 `inbox/` 파일 3개 삭제 변경은 건드리지 않았다. 커밋/푸시하지 않았다.


> 세션 시작/종료 시 이 파일을 갱신한다. 맨 위가 최신.

## 2026-12-03 (Codex, Burp History 메모/하이라이트 API — 완료)
**완료: 서버 측 Burp History 주석/하이라이트 수정과 필터 추가** — 시작 시점 HEAD `a209323`.
- 시작 전부터 `inbox/archive_ochestration/.gitkeep`, `inbox/game-leaderboards/leaderboards.json`, `inbox/notebook-images/...png` 삭제가 이미 존재. 이 작업에서 건드리지 않는다.
- 범위: V23 마이그레이션, `BurpHistoryItem`, `BurpHistoryService`, `BurpHistoryController`, `BurpHistoryControllerTest`, `BurpHistorySearchTest`. 파서/리포지토리/다른 파일은 수정하지 않는다.
- 변경: `highlight_color` V23, PATCH `/items/{id}`, 소유자 한정 주석/색상 변경, 색상 화이트리스트, `hasNote`/`hasHighlight` 필터, 응답 필드 추가. 검색 기존 오버로드 유지.
- 검증: 지정 Maven 테스트 5개 모두 통과(총 20 테스트, 실패/오류 0), `git diff --check` 통과. 리포지토리/JPA 스키마는 H2 `create-drop`로 검사했으며 실제 MySQL/Flyway 적용은 확인하지 않음.
- 주의: PATCH는 null 필드를 변경 없음으로 처리하고 빈 문자열을 비우기 값으로 처리한다. 기존 `replaceWith()`의 comment 복사 동작은 사용자 지시에 따라 변경하지 않았다.
- 커밋/푸시하지 않는다.

## 2026-12-03 (Claude Code, Burp History 서버 모드 데이터 유실 버그 수정 — 완료, `71ddeca`)

**완료: `/dashboard/diag/burp-history-viewer` 서버 모드에서 업로드한 히스토리 중 극히 일부만 조회되던
버그의 근본 원인을 찾아 수정했다.**

- 원인: `BurpHistoryParser.readItem()`의 `dedupeKey`가 요청/응답 **본문 해시만**으로 만들어졌다
  (`req.ref()+"|"+resp.ref()`). GET/OPTIONS처럼 바디가 없는 요청, `<response>` 자체가 없는 항목,
  base64 디코딩 실패 항목은 전부 host/method/url이 달라도 같은 키("|" 등)를 공유했다.
  `BurpHistoryItemWriter.save()`는 같은 키를 가진 행을 최신 것으로 덮어쓰는 교차-소스 업서트를
  의도적으로 수행하므로(`BurpHistoryItemWriterTest` 기존 테스트가 이 동작을 검증), 실무에서
  압도적으로 많은 "빈 바디" 항목들이 전부 서로를 덮어써서 마지막 하나만 남았다.
- 수정: 키를 `sha256(host+method+url+requestBodyRef+responseBodyRef)`로 바꿔 host/method/url까지
  반영하도록 함. 교차-소스 업서트 설계 자체는 유지(의도된 기능).
- Codex에 위임(spec28) → diff 직접 리뷰 → `mvn -f backend/pom.xml test -Dtest=BurpHistoryParserTest,BurpHistoryItemWriterTest,BurpHistorySearchTest,BurpHistoryControllerTest,BurpHistoryBodySearchTest` 직접 실행해 전부 통과 확인(5+1+1+7+2건) 후 커밋/푸시.
- 변경 파일 2개뿐: `BurpHistoryParser.java`, `BurpHistoryParserTest.java`(기존 테스트 길이 단언 수정 + 빈 바디/다른 URL 항목이 별도 행으로 저장되는 회귀 테스트 추가).
- **열어둔 것**: 프런트엔드 뷰어(`burp-history-viewer.html`)와 실제 Burp History UI의 완전한 기능
  동등성(컬럼: Comment/Title/Cookies 등 real Burp엔 있지만 이 뷰어엔 없는 컬럼들)은 이번에 손대지
  않음 — 사용자가 보고한 핵심 증상(데이터 유실)만 해결, UI parity는 별도 요청 시 처리.

## 2026-12-03 (Codex, iframe 삽입 확인 도구 수정 — 완료)

**완료: Clickjacking PoC의 미리보기가 대상 화면을 숨기던 문제를 수정했다.** 시작 시 HEAD `87d7433`.

- 기존 기본 템플릿은 대상 iframe에 `opacity:0.01`을 지정하고 회색 미끼 레이어를 덮어, 대상이 정상 임베드돼도 화면에 나타나지 않았다. 이 UI는 사용자의 의도인 “iframe 삽입 허용 여부를 눈으로 확인”과 맞지 않았다.
- 미리보기와 복사용 HTML을 투명 오버레이 없이 직접 iframe을 표시하는 방식으로 변경했다. 입력 URL은 HTTP/HTTPS만 허용하고, 스킴 생략 시 HTTPS를 붙이며 사용자 정보가 포함된 URL은 거부한다.
- 도구 이름과 설명에서 “화면에 뜨면 곧바로 취약”이라는 잘못된 결론을 제거했다. 임베드 가능 여부와 민감 동작의 실제 영향은 구분한다.
- 검증: Vitest 15개 파일/112개 테스트 통과, `npx tsc --noEmit -p tsconfig.json` 통과, `git diff --check` 통과.
- 대상 사이트에는 요청을 보내지 않았다. 사용자가 제시한 헤더는 HTTP 304 응답이며, 원본 200 응답과 브라우저에서 실제 프레임 표시 여부는 별도 확인하지 않았다.

## 2026-12-02 (Claude Code, 신규 세션 검증 — 완료)

**완료: 컨텍스트 없는 새 세션으로 문서/실제 상태 정합성 검증, 발견된 불일치 수정.** HEAD `5d73f61`에서 시작.

- OAB 관련 아래 "미해결" 목록(2026-12-02 Claude 섹션 32번째 줄)과 AGENTS.md의 "OAB 미확인" 문구는 **당시 기준 사실, 지금은 stale** — `.mcp.json` 등록(`b634eba`)으로 해소됨, AGENTS.md 본문을 직접 갱신(과거 날짜 기록은 그대로 보존).
- `.claude/worktrees/agent-*` 9개 정리는 실제로 완료됐음(`git worktree list`로 재확인, Orca 워크트리 3개만 남음) — 32번째 줄의 "정리 안 됨" 메모는 그 시점 이후 처리된 것, `TASKS.md` 완료 항목이 맞음.
- README.md `GET /api/trading/us-em10/state`는 틀린 경로였음 — 실제 컨트롤러는 `@RequestMapping("/api/trading/em10")` + `@GetMapping("/state")`라 `/api/trading/em10/state`가 맞다. README 수정함.
- CLAUDE.md 이메일 제거(`b634eba`) 재확인, 현재 흔적 없음.
- `product-updates.generated.json` 미추적 확인 재검증, `TASKS.md` 기록과 일치.

## 2026-12-02 (Codex, 공통 컨텍스트 병합 — 완료)

**완료: 기존 공통 문서와 앞선 보안·로직 감사 기록을 대조해 인수인계를 갱신했다.** 시작 시 저장소 HEAD와 `origin/main`은 `e01c072`로 같았다. 이 작업은 문서만 다뤘으며 애플리케이션 코드, `.env`, 서버에는 손대지 않았다.

- 시작 전 작업 트리에는 `inbox/archive_ochestration/.gitkeep`, `inbox/game-leaderboards/leaderboards.json`, `inbox/notebook-images/...png`의 삭제가 있었다. 기존 세션 기록도 이 세 삭제가 당시부터 남아 있었고 원인이 불명이라고 적고 있으므로 복원하거나 스테이징하지 않는다.
- 문서 대조 도중 `CLAUDE.md`에 Cloudflare 계정 표시 이메일을 제거하는 별도 변경이 나타났다. 다른 세션의 변경으로 취급하고 내용을 보존하며 이 작업의 커밋에 넣지 않는다.
- `.env` 값은 읽지 않았다. 운영 `AUTH_ENABLED`, 토큰 재발급 여부, 서버 DB 마이그레이션 및 런타임 상태는 이번 작업에서 확인하지 않는다.
- Open Agent Bridge 서버는 이 Codex 실행의 MCP 목록에 나타나지 않았고 Claude CLI도 사용할 수 없었다. 작업 중 `.mcp.json`이 새로 생기고 `.agents/TASKS.md`가 별도 변경되는 등 다른 세션의 동시 작업 징후가 확인됐다. `TASKS.md`에는 OAB 연결 완료라고 적혔지만 `.mcp.json`은 untracked이고 MCP 목록에 OAB가 없어 연결 여부는 확인되지 않는다. Codex 앱 스레드 도구 호출도 앱 서버 라우팅 문제로 사용할 수 없었으므로, 이 저장소 문서와 현재 접근 가능한 Codex 작업 기록만 근거로 삼았다.
- 보안감사 작업 이력·검증·잔여 운영 항목은 `HANDOFF.md`, 기술 선택은 `DECISIONS.md`, 과거 예약 커밋 실패 및 다중 JVM 제한은 `TROUBLESHOOTING.md`, 테스트 시점/한계는 `WORKFLOW.md`에 병합했다. `TASKS.md`는 감사 항목을 포함해 다른 세션의 변경과 같은 파일에서 수정 상태이므로 통째로 스테이징·커밋하지 않고 원본 상태를 보존한다.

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
