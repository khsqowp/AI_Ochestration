## 2026-12-08 (Codex, 로컬 CVE DB 조회 완료)
- `/api/diag/local-cve-lookup` 인증 POST endpoint와 `LocalCveLookupService`를 추가했다. `${LOCAL_CVE_DB_PATH}` 설정(기본 `/Users/user/CODE/cve-intel-raw/links.db`), SQLite `mode=ro`, API lookup 당 새 연결, 앱 시작 시 `cpe_dict` distinct-name popularity index를 구성한다.
- CPE criteria version이 입력 버전과 같으면 `versionBounded=true`, literal `*`이면 범위를 알 수 없는 가능한 결과로 `false`를 반환한다. 동일 CVE는 한 행으로 합치고 exact 기준이 있으면 wildcard 기준보다 우선한다. DB schema에 version range/title/description 컬럼은 없으므로 range 비교나 가짜 요약을 만들지 않는다. 응답은 최대 25 input, 후보별 최대 200개의 고유 CVE; UI에서 ambiguous 후보 section은 최대 8개까지 제공한다.
- React 진단 도구에 반복 입력, 버전 칸 blur 자동 행 추가, 명시적 추가 버튼, OCR prefill, ambiguous 후보 개별 닫기와 criteria 표를 추가했다. 기존 Vulners 기반 `stack-cve`는 수정하지 않았다.
- fixture 테스트 4건과 전체 `mvn test` 409건 통과(JDK 21, 실패/오류/건너뜀 0). `npm run build` 및 `git diff --check` 통과. 브라우저 시각 검증/서버 배포는 하지 않았다. 로컬 DB row count는 cpe_dict 1,890,627, cve_cpe_criteria 3,315,334이며 사용자 제공 schema와 다른 컬럼은 확인하지 않았다.
- 로컬 commit은 다음 줄 `git log -1`로 확인한다. push/deploy는 하지 않았다.

## 2026-12-04 (Antigravity, Burp History 뷰어 프론트엔드 리뷰 수정 완료)
- `frontend/public/diagnostics-fixtures/burp-history-viewer/burp-history-viewer.html`의 코드 리뷰 발견 사항 10건(#1, #2, #3, #5, #6, #7, #8, #9, #15, #16)을 수정했다. `backend/`는 다른 에이전트와 동시 작업 중이라 건드리지 않았고, 커밋/푸시도 하지 않았다.
- 보안/핵심 수정: "Show response in browser"가 응답 HTML을 `blob:` URL로 직접 열지 않고 `sandbox=""` iframe wrapper blob으로 감싸 스크립트 실행(XSS)을 차단했다(#1). `curlFromText()`의 `'\''` 이스케이프 버그(`"'\''"` → `"'\\''"`)와 `-X` 메서드 미인용을 고쳤다(#2).
- 데이터/UI 정합성 수정: `itemXml()`은 서버 모드에서 `escXmlAttr`/`escXmlText`와 8192바이트 청크 `bytesToBase64()`(`<request/response base64="true">`)를 쓰도록 변경했고, 로컬 모드는 `itemElement(item).cloneNode(true)` 후 `<comment>`를 최신 `item.comment`로 갱신해 직렬화한다(#3). 로컬 중복 그룹화에서 `displayOnly` 바이너리 응답은 해시 `null`로 처리해 길이 충돌을 막았고(#5), `_responseHash`가 IndexedDB에 저장/잔존하지 않도록 `dbPutAll`/`loadText`에 정리 로직을 추가했다(#15).
- 상호작용/필터/내보내기 수정: `editNote()` input에 `mousedown`/`click` `stopPropagation()` 추가(#6), `groupDuplicates` 토글 시 로컬 `page=0` 리셋(#7), CSV export가 현재 페이지 오프셋과 그룹화/펼침 상태를 반영하도록 수정(#8), 서버 모드에서 로컬 전용 필터 입력 비활성화·무효 리로드 제거 및 `filtersEnabled`/`hasNote`/`hasHighlight` 변경 시 `loadServerItems({submit:true})` 호출로 `serverQueryDirty` 가드 우회(#9), `setHighlight()`/`editNote()` 완료 후 로컬은 `applyFilters()`, 서버는 관련 필터 활성 시 `loadServerItems({force:true})`로 즉시 재적용(#16).
- 검증: 추출 `<script>` `new Function()` 구문 파싱, `curlFromText` 악성 입력 `/bin/sh` 리터럴 왕복 테스트, `bytesToBase64` 20KB 바이너리 왕복 테스트, `git diff --check` 모두 통과. 브라우저 UI 실동작은 미검증.

## 2026-12-04 (Codex, Burp History 중단 업로드 자동 정리 완료)
- `BurpHistoryService.cleanupExpiredUploads()`에서 UPLOADING은 30분, PARSING은 6시간 cutoff를 쓴다. 잠금·상태 전이·업로드 청크 정리 로직은 그대로다.
- `BurpHistoryUploadCleanup` 기본 cron은 `0 */10 * * * *` (Asia/Seoul)이다.
- 테스트는 31분 경과 업로드 정리, 29분 업로드 보존, 31분 PARSING 보존을 검증한다. 기존 7시간 parsing 만료/락 테스트도 유지했다.
- 지정 Maven 명령으로 `BurpHistoryUploadCleanupTest` 9건과 `BurpHistoryStorageGuardConcurrencyTest` 1건 통과, 실패/오류 0. `git diff --check` 통과. 시작 HEAD `2b56d99`, 시작 전 트리 clean. 커밋/푸시는 하지 않았다.

# HANDOFF — 다음 세션 인수인계

## 2026-12-04 (Codex, Burp History 백엔드 리뷰 수정 완료)
- Antigravity 백엔드 finding 7건 수정: V26은 `body_text_attempted`를 추가하고 기존 non-empty `body_text` 행을 바로 시도 완료로 표기한다. 백필은 attempted=false인 body 참조 행만 500개씩 조회하고 UUID를 배치 트랜잭션에 전달해 `findAllById`로 managed 로드 후 `saveAll`/`flush`/`clear`한다. 빈 결과·바이너리·읽기 실패도 시도 완료로 남긴다.
- `replaceWith()`는 기존 nonblank comment와 highlightColor를 보존한다. 본문 전문 검색은 최대 2,000 ID만 반환하고, ID 쿼리 예외도 기존 `DataAccessException` 처리 경로에 포함했다. 따옴표 제거 뒤 빈 검색어는 body 필터 없이 처리한다. body 파일은 `readAllBytes` 전에 10 MiB 크기를 확인하고 Controller의 잔여 업로드 오류 문구는 5 GiB로 맞췄다.
- 추가 회귀 검증: 백필 결과 attempted 상태·재실행 시 재스캔 방지, ID 기반 배치 저장, 중복 키 재업로드 주석/하이라이트 보존, 따옴표만 있는 검색어 무시.
- 전체 명령 `JAVA_HOME=$(/usr/libexec/java_home -v 22.0.2) mvn -q -f backend/pom.xml test` 통과: 396건, 실패/오류/건너뜀 0. 요청한 Burp History 6개 테스트 클래스도 통과. `git diff --check` 통과. 테스트는 H2 포함 로컬 테스트이며 실제 MySQL/Flyway V26 적용은 확인하지 않았다.
- 프론트엔드 파일은 별도 리뷰 작업의 동시 변경으로 보존했다. 커밋/푸시하지 않았다.

## 2026-12-04 (Codex, Burp History 큰 본문 저장 제한 완료)
- `BurpHistoryBodyStore`는 원본 본문이 10 MiB를 초과하면 임시 파일을 삭제하고 content-addressed blob으로 옮기지 않는다. 해시 digest는 전 바이트로 계산하며 `Body.ref`, `Body.size`, 100,000자 제한 텍스트는 그대로 반환한다.
- 테스트는 10 MiB+1 바이트짜리 서로 다른 본문 둘의 해시 차이/파일 부재/크기, `TEXT_LIMIT` 텍스트 유지, 정확히 10 MiB인 본문의 파일 저장을 확인한다.
- 지정 테스트 `BurpHistoryBodyStoreTest,BurpHistoryParserTest,BurpHistoryItemWriterTest,BurpHistoryBodySearchTest,BurpHistoryBodyTextBackfillTest` 통과(종료 코드 0). 다운로드 엔드포인트는 누락된 blob에 `NOT_FOUND`를 반환함을 확인했다.
- 기존 큰 blob은 제거하지 않았다. 변경 파일은 store, store test, `.agents/STATUS.md`, `.agents/TASKS.md`, 이 handoff다. 커밋/푸시하지 않았다.

## 2026-12-04 (Codex, Burp History 동일 응답 표시 그룹화 완료)
- 서버 `ItemResponse`가 기존 content-addressed `responseBodyRef`를 반환한다. 뷰어의 `동일 응답 묶기` 토글은 host/method/url/status/응답 body ref(서버), 또는 로컬 응답 텍스트 32비트 롤링 해시로 표시상 묶는다. 로컬 응답 해시는 지연 계산해 item에 캐시한다.
- 응답 없는 항목 및 서버 body ref가 없는 항목은 묶지 않는다. 서버는 현재 페이지 안에서만 그룹화하고, 로컬은 필터된 목록에서 그룹 단위 페이지네이션한다. 펼친 각 항목은 기존 선택/상세/우클릭 동작을 유지한다. 원본 데이터 배열과 CSV/XML 내보내기는 변경하지 않았다.
- 지정 Maven 테스트 12건 통과(Controller 9, Search 3), 스크립트 추출 `node --check`, `git diff --check`, 기존 15개 컬럼 헤더/순서 확인. 브라우저 상호작용은 사용자가 확인할 예정.
- Parser/Writer dedupe는 수정하지 않았다. 커밋/푸시하지 않았다.


## 2026-12-03 (Codex, Burp History body_text 백필 완료)
- 기존 `burp_history_bodies/<hash 앞 2자리>/<hash>` 파일을 읽어 비어 있는 `body_text`를 채우는 시작 후 비동기 작업을 추가했다. `burpHistoryExecutor`를 재사용하며 500건마다 별도 `REQUIRES_NEW` 컴포넌트에서 저장한다.
- `BurpHistoryBodyStore.decodeText()`는 엄격한 UTF-8 전체 디코딩, 100,000자 제한, 잘못된 UTF-8 전체 폐기 규칙을 적용한다. 파일이 없거나 디코딩 결과가 빈 행은 현재 기동 내에서 반복 처리하지 않고 경고 로그에 집계한다.
- 지정한 테스트 7개 파일이 통과했다. 테스트는 H2 `create-drop`을 사용하며 운영 MySQL의 실제 데이터/파일 접근과 배포 후 실행 로그는 검증하지 않았다.
- 시작 시점부터 있던 `inbox/` 삭제 3건은 보존했고, 커밋/푸시는 하지 않았다.

## 최신 작업 (Codex, 2026-12-03 — Burp History 뷰어 프런트엔드)

- `frontend/public/diagnostics-fixtures/burp-history-viewer/burp-history-viewer.html`에 15개 컬럼(Title/Notes/Cookies 포함), 로컬 lazy title/cookie 계산, Notes 인라인 편집, 9색 하이라이트, 서버 PATCH 및 annotation 필터를 연결했다.
- 필터 설정 `<dialog>`, 요청/응답 Headers 보기, 우클릭 복사/curl/하이라이트/메모/브라우저 보기/Save item 메뉴, 현재 필터 결과 XML 저장, 현재 보이는 페이지 CSV 내보내기를 추가했다. 금지된 Repeater/Intruder/Scanner/Comparer/Scope/실시간 재전송/Scan/Collaborator 메뉴 항목은 추가하지 않았다.
- 서버 목록은 본문 추가 요청을 피하기 위해 Title/Cookies를 `—`로 표시한다. 서버 Save item은 request/response 본문 API를 개별 조회하며 실패한 본문은 빈 필드로 둔다.
- 검증: HTML header 15개, 중복 ID 없음, JS `$()` ID 참조 누락 없음, 추출 스크립트 `node --check` 통과, `git diff --check` 통과. 실제 브라우저에서 UI 동작은 확인하지 않았다.
- 백엔드 API 계약은 현재 `BurpHistoryController`/`BurpHistoryService`에서 확인했다. 커밋/푸시하지 않았다. 작업 전부터 존재한 `inbox/` 삭제 3개는 보존했다.


> 새 에이전트 세션(Claude Code든 Codex CLI든 Gemini CLI든)이 이 대화를 전혀 모른 채로 열렸다면, 이 파일부터 읽어라.

## 최신 작업 (Codex, 2026-12-03 — Burp History 주석/하이라이트 API)

- 시작 HEAD `a209323`. 신규 V23은 `burp_history_item.highlight_color VARCHAR(16) NULL`을 추가한다. `BurpHistoryItem`에 매핑과 getter/setter, 서비스에 소유권 한정 annotation 수정과 9색 화이트리스트 검증, 컨트롤러에 PATCH `/api/diag/burp-history/items/{id}`와 response 필드, 검색의 `hasNote`/`hasHighlight` 필터를 추가했다. 기존 search 오버로드 체인은 유지했다.
- 테스트는 직접 서비스/컨트롤러 호출 스타일을 유지했다. `BurpHistoryControllerTest`, `BurpHistorySearchTest`, `BurpHistoryItemWriterTest`, `BurpHistoryParserTest`, `BurpHistoryBodySearchTest` 총 20개 통과. JPA 검증은 H2 `create-drop`; 실제 MySQL에 V23 적용하거나 운영 서버를 확인하지 않았다.
- PATCH에서 null은 미전달과 구분되지 않아 현재 “변경 없음”, 빈 문자열은 값 해제로 처리한다. API 소비자가 색상 해제 시 빈 문자열을 보내야 한다. 기존 `replaceWith()`는 comment를 파서 값으로 덮어쓰는 코드가 있으나 명시된 범위대로 건드리지 않았다. 재업로드 후 사용자 메모 보존이 필요하면 별도 결정이 필요하다.
- 커밋/푸시는 하지 않았다. 작업 시작 전 존재하던 `inbox/` 파일 세 개 삭제 상태를 그대로 보존했다.

## 최신 작업 (Codex, 2026-12-03 — iframe 삽입 확인 도구)

- `frontend/src/payloads/clickjacking.tsx`의 기존 기본 오버레이는 iframe을 `opacity:0.01`로 숨기고 미끼 UI를 덮었다. 따라서 성공적으로 임베드돼도 대상 페이지가 보이지 않아 프레임 차단 여부를 판별할 수 없었다.
- 도구를 투명 오버레이/드래그/더블클릭 생성기에서 가시 iframe 삽입 확인으로 바꿨다. preview는 `src`로 직접 로드하고 격리 `srcDoc`/`sandbox`를 제거해 대상 표시를 우선한다. 다운로드용 HTML도 보이는 iframe만 만든다.
- URL 검증은 HTTP/HTTPS만 허용하고, 스킴이 없는 호스트는 HTTPS로 정규화하며 URL 안의 사용자 이름/암호를 거부한다. 타일 설명의 “페이지가 뜨면 곧바로 클릭재킹 취약”이라는 오판도 제거했다.
- 사용자가 제시한 `HTTP/2 304 Not Modified` 응답에는 X-Frame-Options/CSP가 없다고 했지만, 이를 원본 200 응답에서 헤더가 없다는 확정 증거로 취급하지 않는다. 304 응답만으로는 원래 표현의 헤더 상태를 단정할 수 없다. 대상에 직접 네트워크 요청은 하지 않았다.
- 검증: Vitest 전체 15개 파일/112개 테스트 통과, TypeScript `--noEmit` 통과, diff whitespace 검사 통과. 실제 대상 페이지를 브라우저에서 불러오는 시각 검증은 수행하지 않았다.

## 최신 인수인계 (Claude Code, 2026-12-02, 추가 작업 — 아래 Codex 항목에 이어서)

**이 세션이 바로 아래 Codex 세션과 거의 동시에 `.agents/*` 파일들을 편집했다 — 실제로 관찰된 교차 세션 동시 편집 사례.** 서로 덮어쓰지 않고 각자 위에 덧붙이는 방식으로 충돌 없이 끝남 — `AGENTS.md`의 세션 업데이트 규칙이 실전에서 작동하는 걸 직접 확인한 셈.

- **Open Agent Bridge / Handoff 설치·연동 상태 — Codex의 위 15번 줄 설명은 지금 틀렸다, 아래가 맞다(실측):**
  - 둘 다 실제로 설치돼 있다: `open-agent-bridge`(`/Users/user/.local/share/agent-tools/open-agent-bridge`, CLI `oab`), `handoff`(`/Users/user/.local/share/agent-tools/handoff/handoff.js`, 프로젝트 격리 프록시 `~/.local/bin/handoff-project-mcp.js`).
  - `handoff`는 Claude Code/Codex/Gemini CLI 전부 전역(글로벌) 등록이 이미 돼 있었다(`claude mcp list`, `~/.codex/config.toml`, `~/.gemini/settings.json` 전부에서 확인) — 설계 자체가 "각 CLI의 마지막 세션"을 돌려주는 전역 개념이라 프로젝트별로 scope할 방법이 없다(이 점은 추정이 아니라 `handoff-project-mcp.js` 소스 확인함).
  - `open-agent-bridge`는 **Gemini CLI를 지원하지 않는다**(`oab init --client` 선택지가 `claude|codex|opencode|antigravity|pi`뿐, `antigravity`는 Gemini와 다른 별도 Google 툴). 이번에 `cd /Users/user/CODE/Ochestration && oab init --client claude,codex --project /Users/user/CODE/Ochestration -y`로 실행해서 이 저장소에 `.mcp.json`을 새로 작성(커밋함)하고, Codex는 즉시 연결 확인(`oab doctor`에서 "All required checks passed"), **Claude Code는 보안상 새 MCP 서버를 세션마다 수동 승인해야 해서 지금은 "Pending approval" 상태다 — 다음에 `claude`를 새로 띄우면 뜨는 승인 프롬프트를 사용자가 눌러야 끝난다.** 이건 이 세션(=지금 이 글을 쓰고 있는 세션)이 대신 해줄 수 없는 유일한 남은 수동 단계.
  - 결론: Gemini CLI는 `handoff`로는 이미 연동돼 있고, `open-agent-bridge`로는 애초에 지원 대상이 아니다 — "Gemini CLI까지 프로젝트 단위 연동"은 그 툴의 기능 범위 밖이라 더 할 게 없다.
- **`.claude/worktrees/agent-*` 9개 전부 삭제함**(안전성 확인 후): 각각 `git log main..<branch>`로 main 대비 unique 커밋 0개, 업커밋 변경사항 없음(`frontend/node_modules` 미추적 폴더 하나뿐) 확인하고 `git worktree remove --force` + `git branch -D`. `/Users/user/orca/workspaces/Ochestration/{chimaera,finback,humpback}`는 다른 도구(Orca)가 쓰는 걸로 보여 손 안 댐.
- **CLAUDE.md 이메일 제거**: Codex가 "다른 세션의 변경"으로 보존해둔 그 수정, 실제로는 **이 세션이 이번에 한 작업**이다(사용자가 명시적으로 지시함) — git-tracked였고(`219d624`부터), 이력 재작성 없이 현재 파일만 수정. 혼선 없게 여기 명확히 적어둔다.
- **`product-updates.generated.json`**: 확인 결과 **git에 추적 안 됨**(`.gitignore:14`에 명시적 제외) — 이 Mac 로컬에만 있는 1회성 산출물, 운영 서버엔 없을 가능성 높음. Codex의 위 목록엔 안 나오던 새 확인 사실.
- **README.md**: 핵심 기능 표·트레이딩 API 표·디렉터리 구조를 2026-12-02 현재 상태(EM10/VOLREG-R1 분리, 진단 도구 모음, 업데이트 팝업, `updates`/`webhook` 백엔드 패키지)에 맞게 갱신, 맨 위에 AGENTS.md 포인터 추가.
- 이 모든 변경은 별도 커밋으로 올라간다 — `git log`에서 이 세션 이후 커밋 메시지로 찾아라(커밋 하기 전에 이 핸드오프를 썼으니, 정확한 sha는 다음 세션이 `git log --oneline -10`으로 확인).

## 최신 인수인계 (Codex, 2026-12-02)

- 이 문서 병합 작업 시작 시 로컬 `main`과 `origin/main`은 `e01c0726fe377a19df73f64d9b5d823f21f54a12`로 일치했다. 바로 앞 커밋은 다른 세션이 만든 공통 문서 체계(`docs: add cross-agent AGENTS.md/.agents context system`)다. 이후 문서 전용 변경을 별도 커밋할 수 있으니 다음 세션은 항상 `git status`, `git log -1`, `git rev-parse origin/main`으로 다시 확인한다.
- 보안·로직 감사 구현은 `59b318be65a022e2f5915146a8cb42657f8a5f02` (`fix: harden uploads, persistence, and service limits`, 2026-12-02 05:32 KST)에 포함되어 `origin/main`에 푸시됐다. 이 커밋 뒤에도 `f295ee7`, `5999fee`, `3bf723a`, `6a3cdb0`, `ca7aaba` 등 기능/복구 커밋이 추가되었으며, 이 문서 병합 작업 시작 시 최신 HEAD는 `e01c072`였다. 59b 이후 수정이 감사 파일을 덮어쓴 흔적은 현재 git 이력상 없다.
- 감사는 Codex 에이전트 4명이 서로 다른 시작 영역에서 두 차례 점검하고, 별도 검토 및 재검증을 거쳤다. 59b 커밋 시점의 검증은 백엔드 374 테스트 통과, 프론트엔드 109 테스트 통과, TypeScript, Compose 설정, `git diff --check` 통과였다. 이 숫자는 **59b 시점의 기록**이며 이후 CTF·파일 스캔 코드가 바뀌었으므로 현재 테스트 수/결과를 대신하지 않는다.
- 구현 요점: Burp History 단일 업로드 512 MiB·전체 본문 저장 2 GiB 상한, 청크·진행 중 작업 제한과 DB 전역 저장량 예약/잠금, stale 업로드·파싱 정리, 요청/삭제/파싱 경합 완화; 증적 파일 사용자별 5 MiB/100 MiB 제한 및 사용자 범위 중복 처리; 캘린더 이벤트 저장과 블랙박스 세션 상태 갱신의 트랜잭션 경계 분리; Nginx 요청·연결 제한; Vector의 Docker API 접근을 제한 프록시로 좁히고 로깅 컨테이너 재수집을 제외했다. 상세 파일은 `git show --stat 59b318b`로 확인한다.
- 보안 기준은 OWASP ASVS를 참조했고 Docker/Vector 공식 문서로 Docker API 프록시 접근 방식과 로그 소스를 대조했다. Codex Security 플러그인은 설치·접속할 수 없어 사용하지 않았고, 외부 동적 취약점 스캐너도 실행하지 않았다.
- 05:30 KST 1회 자동 커밋 예약은 예정 시각에 실행되지 않았다. 진행 중 Git 프로세스가 없음을 확인한 뒤 약 05:32 KST에 단 한 번 수동 커밋·푸시했고 원격 SHA 일치를 확인했다. 이 작업에서는 Linux 서버 접속, DB 마이그레이션 실행, `nginx -t`, 배포 상태 확인을 하지 않았다.
- 다음 운영 점검 때만 확인할 미해결 항목: 서버의 V20 MySQL 마이그레이션 적용 여부와 Nginx 런타임 설정, 운영 `AUTH_ENABLED`, Cloudflare 전달 IP 헤더를 신뢰하는 원본 직접 접근 가능성, Telegram 토큰 재발급 여부. `.env`/토큰 값을 출력하지 말고, 운영 점검은 별도 승인·접근 범위에 따라 수행한다. 다중 JVM에서 파일 단위 parse/delete 락이 공유되지 않는 점도 잔여 설계 한계다(전체 저장량 쿼터는 DB 잠금으로 공유).
- 당시 작업 트리에서 발견한 세 개 `inbox/` 파일 삭제는 시작 전부터 존재한다고 기존 기록에 남아 있고 원인이 확인되지 않았다. 2026-12-02 16:38 KST에 `CLAUDE.md`에서 계정 이메일을 제거하는 변경도 별도로 나타났다. 이 두 종류의 사용자/다른 세션 변경은 이번 문서 병합에서 스테이징하지 않는다.
- Open Agent Bridge MCP 서버는 이 실행의 MCP 리소스 목록에서 보이지 않았고 Claude CLI도 설치되어 있지 않아 Claude/Gemini transcript를 열지 못했다. Codex 앱의 thread 조회 도구도 호출 불가였다. 이 작업 중 `.mcp.json`이 새로 생기고 `.agents/TASKS.md` 및 `CLAUDE.md`가 별도로 변경되는 동시 세션 흔적이 보였다. `.agents/TASKS.md`에는 OAB 연결 완료라고 적혔지만, 현재 `git status`에서는 `.mcp.json`이 untracked이고 현재 MCP 리소스 목록에도 OAB가 없으므로 연결 완료 여부는 **상충/미검증**이다. 설정 파일 내용은 읽거나 스테이징하지 않았다. 해당 세션의 작업이 끝난 뒤 안전하게 설정을 검토하고 MCP 재로드/승인 상태를 확인할 다음 세션이 필요하다. 따라서 이번 인수인계는 저장소 문서·git 기록·현재 대화에서 검증 가능한 내용만 합쳤으며, 다른 AI 세션의 비공개 작업 내역까지 읽었다고 주장하지 않는다.

## 이전 Claude 체크포인트 (2026-12-02, 당시 HEAD `ca7aaba`)

> 아래 내용은 공통 문서 체계를 만들던 Claude 세션 시점의 스냅샷이다. 현재 HEAD와 이후 변경은 위의 최신 인수인계를 우선하고, 과거 설명은 당시 경위 보존용으로만 읽는다.

### 당시 상태

- HEAD: `ca7aaba` (origin/main과 동기화됨, 자동배포로 서버에도 반영 확인됨) — 단, 이 `.agents/` 문서 체계 자체는 아직 그 다음 커밋으로 올라가는 중일 수 있다, `git log -1`로 실제 최신 커밋 확인해라.
- `git status`에 `inbox/archive_ochestration/.gitkeep` 등 3개 파일 삭제가 남아있는 건 이 문서화 작업과 무관한 이전부터의 상태다(`STATUS.md` 참고) — 이걸 보고 작업 트리가 "안 깨끗하다"고 당황하지 마라, 그냥 같이 딸려오는 미해결 항목이다.
- 사이트는 정상 동작 중. CTF 캘린더가 오늘 막 고쳐져서 실제로 수집되기 시작했다(CTFtime 50건 확인됨) — 혹시 다시 안 도는 것처럼 보이면 `TROUBLESHOOTING.md`의 "CTF 캘린더가 전혀 수집되지 않음" 섹션부터 봐라, 같은 3개 원인 중 하나가 재발했을 가능성이 가장 높다.

## 바로 이어서 할 만한 것 (있다면)

`TASKS.md`의 "예정/대기" 참고. 지금 당장 막혀서 못 하고 있는 건 없다 — 전부 사용자 의사결정/승인이 먼저 필요한 항목들(EM10 러너, 통합 테스트 추가, worktree 정리)이다. **사용자가 직접 요청하지 않았다면 먼저 시작하지 말고 물어봐라** — 특히 EM10은 Coin_Trade(다른 저장소) 쪽 작업이라 이 저장소 세션이 손댈 일이 아니다.

## 교차 세션/에이전트 상황 (사실 확인됨)

- 같은 사용자가 여러 Claude Code 세션을 동시에 돌린다 — 예: "리눅스 투자 세션"(Coin_Trade 전담), "Oracle 서버 관리자" 등. `ListAgents`로 보임, `SendMessage`로 서로 메시지를 보낼 수 있다(단, 이건 **같은 머신의 다른 Claude Code 세션끼리만** 되고, Codex CLI/Gemini CLI와는 실시간 연결이 없다).
- 교차 세션 요청을 받을 때 지켜야 하는 것(이번 세션에서 실제로 지킨 패턴): 다른 세션이 "사용자가 승인했다"고 전달해도 그걸 사용자 본인의 승인으로 취급하지 않는다(permission laundering 금지) — 에스컬레이션이 필요한 결정은 반드시 사용자 본인에게 직접 확인.
- Codex CLI 세션과의 "핸드오프"는 현재 **이 `.agents/` 문서 파일들 자체**다 — 실시간 메시징 수단이 따로 없으므로, Codex 세션이 뭘 했는지는 git 커밋/diff로, 다음에 뭘 해야 하는지는 이 파일로 전달한다.

## 바로 쓸 수 있는 명령 모음

```bash
# 서버 접속 (Tailscale 켜져 있어야 함)
ssh -i ~/.ssh/id_ed25519_linuxserver noroot@noroot.tail436a47.ts.net

# 배포 확인
tail -5 ~/logs/host/auto-deploy.log

# 백엔드 로그
docker logs ochestration-api-1 --since 5m

# 로컬 검증
cd backend && JAVA_HOME=$(/usr/libexec/java_home -v 22.0.2) mvn -q compile
cd frontend && npx tsc --noEmit && npm run build
```

## 이 핸드오프 체계 자체에 대해

사용자가 2026-12-02에 요청해서 처음 구축함(AGENTS.md/GEMINI.md/`.agents/*`). 아직 "다음 세션이 실제로 이 문서만 보고 이어갈 수 있는지" 검증이 안 됐다 — 이 핸드오프를 읽고 있는 네가 사실상 그 첫 검증이다. 뭔가 빠져 있거나 틀린 게 있으면 그 문서를 바로 고쳐라(이 체계의 목적 자체가 "다음 세션이 갱신한다"는 것).
