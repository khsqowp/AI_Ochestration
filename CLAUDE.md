# ochestration_finance — 작업 가이드

개인 금융 관리 페이지. `/Users/user/CODE/Ochestration`의 자매 저장소로 새로 시작함. 전체 인프라 그림은 `/Users/user/CODE/Ochestration/CLAUDE.md`에 있고, 거기서도 이 문서를 가리킨다.

## 상태 (2026-11-11 기준)

- Cloudflare 쪽 끝남: `finance.khsqowp1.my` → DNS CNAME `cc985378-6620-4fc0-a7b2-876083169cd4.cfargotunnel.com` → Tunnel **Ochestration** (Zero Trust → Networking → Tunnels → Ochestration → Routes, Published application으로 등록됨)
- 급여 계산기·고정지출·연간 결제·가계부·저축 계획 화면이 `public/`에 있음.
- **Ochestration 로그인 연동 + 계정 기반 서버 저장 완료.** 로그인하면 어느 기기에서든 같은 데이터가 보임. 비로그인 상태에서도 기존처럼 `localStorage`만으로 동작(서버로 아무것도 안 감).
- 포트: **5555**
- **배포(2026-12-17~): git 기반 pull 배포.** 소스는 `https://github.com/khsqowp/AI_Ochestration.git`의 **`finance` 브랜치**(orphan, main과 무관 — main은 절대 건드리지 않음). linuxserver `/home/noroot/CODE/ochestration_finance`가 이 브랜치의 체크아웃(`.env`는 untracked, 서버에만 있음). cron `*/5 * * * *`가 `scripts/deploy.sh`를 실행: fetch → 새 커밋이면 `merge --ff-only` → `docker compose up -d --build` → `/healthz` 확인. 실패 sha는 `~/.local/state/ochestration_finance/failed-sha`에 기록해 재시도 안 함, 비상정지는 같은 디렉터리에 `PAUSE` 파일. 로그 `~/logs/host/finance-deploy.log`. 즉 **`git push origin finance`만 하면 5분 안에 반영**. 볼륨 `finance_data`(사용자 데이터)는 절대 `down -v` 금지. 이전 rsync 수동 배포 직전 백업: 서버 `~/backups/ochestration_finance-pre-git-2026-12-17.tgz`(.env 포함, 600).
- 서버 재부팅 복구: docker.service enabled + 컨테이너 `restart: unless-stopped` + 사용자 정의 네트워크 `ochestration_app`은 도커가 영속 보관하므로 부팅 순서와 무관하게 복구됨.

## 인증 + 동기화 동작 방식

- Ochestration 메인 앱 쿠키(`orchestration_session`, HttpOnly JWT, env `JWT_SECRET`)에 **Domain 속성을 `.khsqowp1.my`로 추가함** (`Ochestration/backend/.../AuthController.java` + `AuthProperties.java`, env `AUTH_COOKIE_DOMAIN`). linuxserver `.env`에도 반영하고 api 재배포 완료(2026-11-11). **SSO 완료**(서버에 `AUTH_COOKIE_DOMAIN` 설정됨). 이제 `finance.khsqowp1.my`도 그 쿠키를 받는다.
- **JWT 서명 알고리즘 주의**: linuxserver의 `JWT_SECRET`은 86바이트라 jjwt(`Keys.hmacShaKeyFor`)가 키 길이 기준으로 자동으로 **HS512**를 고른다(HS256 아님 — 바이트 길이가 바뀌면 또 달라질 수 있음). `src/auth.mjs`는 `algorithms: ["HS256","HS384","HS512"]` 전부 허용하게 돼있음 — 다시 HS256만으로 좁히지 말 것.
- **동기화 레이스 컨디션 수정 + 디바운스 제거(2026-11-12, Codex 에이전트)**: `syncOnLoad`의 서버 GET 대기 중 사용자가 수정하면 서버 데이터로 그 수정을 덮어쓰던 문제는 fetch 시작 시점 로컬 스냅샷과 비교해서 바뀌었으면 로컬을 유지/푸시하는 방식으로 그대로 유지. 이후 `queueSync`의 800ms 디바운스는 제거해서 매 변경을 즉시 `PUT /api/state`로 보낸다 — 전송 중에 또 바뀌면 그 상태를 바로 보내지 않고 "다음에 보낼 최신 상태"로만 기록해두고 현재 전송이 끝나는 즉시 이어서 보내 두 PUT이 동시에 나가는 일은 없게 함. 호출마다 증가하는 시퀀스 토큰으로, 더 최신 edit이 큐에 들어온 뒤 늦게 도착한 과거 응답이 상태 텍스트를 덮어쓰지 못하게 막음. `flushSync()`는 `pagehide`/`visibilitychange(hidden)`에서, 아직 전송을 시작하지 못하고 대기 중인 최신 edit이 있을 때만 그걸 즉시 `keepalive` PUT으로 밀어보내는 역할로 단순화함(이미 보낸 요청은 모든 PUT이 기본 `keepalive: true`라 언로드 후에도 전송이 이어짐). `src/db.mjs`의 사용자 파일별 쓰기 큐 + 매번 고유 temp 파일명 수정은 그대로 유지. `test/sync.test.mjs` 재작성 포함해 `npm test`로 전부(44개) 통과 확인됨.
- 로컬 개발(`http://localhost`)에서는 `AUTH_COOKIE_DOMAIN`을 비워두는 게 기본값 — `.khsqowp1.my` 쿠키는 localhost에 안 묶이므로 로컬에서 로그인 쿠키 테스트는 안 됨(정상).
- 이 앱(`src/auth.mjs`)은 그 쿠키를 받아 메인 앱과 **동일한 `JWT_SECRET`**으로 HS256 서명을 검증하고 `sub`(userId)를 꺼내 쓴다. 검증 실패/쿠키 없음 → `/api/state`는 401, 화면은 비로그인 모드(localStorage만)로 동작.
- 데이터 저장: SQLite나 별도 DB 컨테이너 대신 **사용자당 JSON 파일 하나** (`src/db.mjs`, Docker volume `finance_data:/app/data`). 사용자가 한 명뿐이고 데이터량도 작아서 이걸로 충분 — 과설계 피함. 쓰기는 temp 파일 + rename으로 원자적.
- 클라이언트(`public/sync.mjs`): 로드 시 `GET /api/state` 시도 → 인증 안 됨(401)이면 지금처럼 로컬만 사용(`#sync-status`에 안내). 인증되고 서버에 실데이터 있으면 그걸로 로컬을 덮어씀. 인증됐는데 서버가 비어있고 로컬에 기존 기록이 있으면(첫 로그인 상황) 반대로 로컬 → 서버로 올려 보존. 이후 모든 변경은 `localStorage` 저장 + 서버 PUT 둘 다 실행(800ms 디바운스는 2026-11-12에 제거됨 — 위 항목 참고, 이 문장은 낡은 서술이었음).
- **동시 수정 충돌(2026-12-18 Phase 1)**: 상태 파일에 서버 `revision`(단조 정수, 옛 파일은 0)이 같이 저장된다. `GET /api/state`는 본문 `revision` + `ETag`를 주고, `PUT /api/state`는 `If-Match: "<rev>"`(또는 본문 `revision`)가 **필수**(없으면 428, 오래됐으면 409 `revision_conflict` + 현재 revision). `force` 같은 우회는 없다. 클라이언트(`public/sync.mjs`+`merge.mjs`)는 409를 받으면 서버 최신본을 받아 id/key 단위 3-way 병합(내가 건드린 항목만 내 것, 나머지는 서버 것) 후 재전송하고, 같은 항목을 양쪽이 다르게 바꿔 병합 불가면 **덮어쓰지 않고** 충돌 배너를 띄우고 새로고침 전까지 멈춘다.
- **PUT 검증**: `Content-Type: application/json` 아니면 415, JSON 깨짐/배열/누락 필수 키(salary, monthlyExpenses, annualExpenses, categories, transactions) 400 — 나쁜 본문이 기본 상태로 기존 데이터를 덮는 일은 없다. 이전 파일은 쓰기 직전에 `<userId>.json.bak`(0600, 롤링 1개)으로 원자적 보존. 한 요청에서 거래가 50% 넘게 줄면(이전 10건 이상일 때만) `X-Confirm-Shrink: yes` 없이는 409 `shrink_confirmation_required`(현재 UI에는 전체삭제/복원 기능이 없어 사고 방지용). 본문 한도 10MB(고유ID 추가로 8MB에서 상향)(스키마 최대 10,000행 최악 크기 ×1.25 이상 — `test/state-limits.test.mjs`가 계산), 초과는 413 `payload_too_large`.
- **저장 실패 표시**: 2xx가 아닌 모든 PUT 결과는 사라지지 않는 배너(`public/sync-banner.mjs`, "저장 실패 — 새로고침하면 변경이 사라질 수 있습니다" + 다시 시도)로 보인다. 
- **파생 CSV 실패**: 상태 저장은 유지, 응답에 `warnings:[{code:'derived_files_failed', importIds}]`, 로그(JSON 한 줄), import 디렉터리에 `dirty.json` 표시 → 다음 PUT / `GET /api/imports` / 수정본·삭제본 다운로드 / 서버 기동 스윕(`sweepDirtyImports`)에서 재생성. 삭제 로그는 지워지기 직전의 마지막 값을 기록(`last.json` 보조 스냅샷).

## ⚠️ 반드시 확인할 것 — Cloudflare Service URL

cloudflared 컨테이너는 Ochestration의 docker-compose `app` 네트워크(실제 이름 `ochestration_app`) 안에서 돈다. 호스트 네트워킹이 아니라서 **cloudflared 입장에서 `localhost`는 자기 자신**이다.

이 저장소의 `docker-compose.yml`이 `ochestration_app` 네트워크에 서비스명 `finance`로 붙으므로, Cloudflare 터널 라우트의 **Service URL은 `http://finance:5555`여야 한다.** `http://localhost:5555`로 넣었다면 안 열린다 — Cloudflare 대시보드에서 Route 수정해서 `localhost` → `finance`로 바꿀 것.

확인 방법: linuxserver에서 `docker compose -p ochestration ps` 로 네트워크 이름 재확인, `docker network inspect ochestration_app`로 `finance` 컨테이너가 붙어있는지 확인.

## 구성

Node.js + Express + `jsonwebtoken`(JWT 검증) — Ochestration 메인 앱과 별개 스택이라도 무방하다고 판단(금융 페이지는 Spring Boot 스택을 꼭 맞출 필요 없음).

```
ochestration_finance/
├── CLAUDE.md
├── README.md
├── package.json       # "type": "module"
├── src/
│   ├── index.js       # Express: 정적 파일 + /healthz + /api/state (GET/PUT)
│   ├── auth.mjs       # orchestration_session 쿠키 → JWT 검증 미들웨어
│   └── db.mjs         # 사용자당 JSON 파일 저장/로드
├── public/            # 급여 계산기, 고정지출, 가계부, 저축 계획 UI
│   ├── persistence.mjs  # 상태 검증/정규화(sanitizeState) — 서버도 동일 모듈 재사용
│   └── sync.mjs         # 로드 시 서버 동기화 + 디바운스 PUT
├── test/              # 계산·저장·이전 테스트 (서버 쪽 테스트는 아직 없음)
├── docs/analysis.md   # 계산 원리와 조사 근거
├── Dockerfile
├── docker-compose.yml # finance_data 볼륨, ochestration_app 외부 네트워크
├── .env.example
└── .gitignore
```

## 아직 안 한 것

- 서버 쪽(`auth.mjs`/`db.mjs`/`/api/state`) 자동화 테스트 없음 — 수동 curl 스모크 테스트만 거침(2026-11-11).
- 자동 거래내역 수집(은행/카드 연동) 없음 — 수기 입력만.
- `ochestration_finance`를 Ochestration 메인 `docker-compose.yml`에 합칠지, 지금처럼 독립 compose + external network 공유로 유지할지는 아직 독립 운영으로 유지 중.
- git 저장소화 여부(로컬 커밋만 할지, GitHub에 올릴지) 미정.

## /test 가계부 대시보드 (2026-12-18)

구조·데이터 레이아웃·위젯/라우트 추가법은 `docs/ARCHITECTURE.md`, 로직 감사 결과는 `docs/dashboard-logic-audit.md`.

- **ADMIN 전용**: `requireAdmin` 단일 게이트(`/healthz`만 공개), `/api/*`는 `Cache-Control: private, no-store`. `test/gate.test.mjs`가 모든 라우트를 열거해 401/403/ADMIN을 검사한다.
- 실데이터: `GET /api/state` → `sanitizeState`, 모든 변경은 `lib/store.mjs` → `queueSync`(PUT). localStorage 안 씀. "샘플 보기"는 읽기 전용 샘플. DOM은 `h()`/textContent만(innerHTML 금지).
- **지출 의미(모든 지출 수치 공통)**: expense만, 내 몫 = `Math.round(amount/splitCount)`(항목별 half-up). 현재 지출 = 선택 월 전체(오늘 이후 날짜 포함). 금일 = KST 오늘, 금주 = KST 월~일(월·연 경계 포함), 둘 다 선택 월과 무관. 월 고정액 = `monthlyExpenses` 합, 연회비 준비 = `ceil(annualExpenses 합/12)`(메인 페이지와 동일). 도넛 % = 최대잔여법(합 100.0), 카테고리 8개 이상일 때만 상위 6 + '기타'. 월별 차트 = 선택 연도 12개월, 미래 월은 그리지 않음.
- **상태의 선택 필드(모두 하위 호환, 없으면 키 자체가 없음)**: 거래 `time`("HH:MM"), `splitCount`(2~20), `importId`(uuid, 서버에 있는 업로드만 유지); 상태 `dashboardAllocation:[{id,name,percent}]`(최대 12행, 합계 정확히 100, 없으면 월급 계획 40/5/5/50 기본값), `merchantRules:[{key,categoryId}]`(key=정규화 상호, 최대 500, 지출 카테고리만).
- **설정 패널(톱니바퀴)**: 월급(10만 원 단위, 0~500만), 월 고정액 항목, 연회비/연간 결제 항목(월 환산 표시), 투자 분배, 결제 카테고리(추가/이름 변경/삭제 — 삭제 시 항목은 '기타 지출'로 이동, 해당 규칙 제거; 색상 변경은 미지원), 상호명→카테고리 규칙(+규칙 다시 적용), 업로드 내역.
- **분류 규칙**: 결제 분류를 바꿀 때 같은 상호가 더 있으면 "이 건만 / 같은 상호 모두 변경 + 규칙 저장" 선택. 우선순위: 저장된 규칙 > CSV 분류 열 > 기타 지출. 상호 정규화 = NFKC·소문자·공백 정리(`public/merchant.mjs`), 중복 키 = 날짜|정규화 상호|금액(CSV와 수동 추가 동일).
- **CSV 업로드**: 브라우저에서 UTF-8→EUC-KR/CP949 순으로 디코드, 헤더 자동 탐지(앞 30행), 금액/날짜 다양한 형식, 취소(취소여부/상태 열, 원거래+음수 쌍 상쇄) 제외, `구분=취소`(양수 금액) 행은 같은 파일의 같은 상호·금액 원거래와 상쇄하고 파일에 없으면 기존 내역의 원거래를 삭제(미리보기 '기존 내역 삭제'), `고유ID` 열은 `tx.sourceId`로 저장해 있으면 ID로만 중복 판정(없으면 날짜|상호|금액), 기본 카테고리 카페·생활은 `categorySeed` 플래그로 기존 사용자에게 1회만 추가, 미리보기 후 확정. **확정 시 먼저 원본을 `POST /api/imports`로 서버에 보관**(실패하면 항목을 추가하지 않음). 서버: `data/imports/<userId>/<importId>/original.csv`(한 번만 기록, 0600), `meta.json`, 상태 변경 시 `current.csv`/`deleted.csv` 재생성(수정여부 Y/N, 삭제일시), 모든 CSV는 UTF-8 BOM + 수식 주입 방어. 사용자당 500개/200MB 상한, 5MB/파일, 텍스트만. 다운로드는 설정 > 업로드 내역(`GET /api/imports/:uuid/original.csv|current.csv|deleted.csv`). 백업은 `finance_data` 볼륨 전체(ARCHITECTURE.md 참고).
- 테스트: `npm test`(dashboard-audit, csv-import, merchant, settings, persistence, server-imports, gate 등).

## 보안 하드닝 (2026-12-18, Phase 2 — 상세/체크리스트는 `docs/SECURITY.md`)

- **CSP**: `script-src 'self'; style-src 'self'` — **인라인 `<script>`/`<style>`/`style="..."`/`onclick=` 금지**. 스타일은 CSS 파일 클래스나 JS의 `el.style.x = ...`(CSSOM)로만. `setAttribute('style', ...)`와 `cssText`는 CSP 위반이다. 모든 응답에 보안 헤더(`src/security-headers.mjs`), HTML은 `no-store`, HSTS는 `X-Forwarded-Proto: https`일 때만.
- **Origin 가드**(`src/origin-guard.mjs`): GET/HEAD/OPTIONS 외 요청은 `Sec-Fetch-Site`가 same-origin/none이거나(없으면) `Origin`이 `ALLOWED_ORIGINS`(쉼표 구분; 기본 `PUBLIC_ORIGIN`, 그것도 없으면 `https://finance.khsqowp1.my`) 또는 요청 자신의 출처(X-Forwarded-Host/Proto 반영)와 같아야 한다. 아니면 403 `{"error":"bad origin"}`. 브라우저가 아닌 클라이언트(curl 등)는 쓰기 요청에 `Sec-Fetch-Site: same-origin` 또는 맞는 `Origin`을 직접 붙여야 한다. `POST /api/imports`는 text/csv·text/plain·application/octet-stream만, `PUT /api/state`는 application/json만(415).
- **JWT**(`src/auth.mjs`): `exp` 필수(+8일 상한), `sub`는 `^[A-Za-z0-9_-]{1,64}$`, `role`은 문자열. `JWT_SECRET`이 없거나 32바이트 미만이면 **프로세스 시작 시 즉시 종료**(요청 시에는 `{"error":"server misconfigured"}` 500). `src/db.mjs safeUserId`는 잘못된 ID를 걸러서 합치지 않고 던진다.
- **컨테이너**: 비root(`USER node`, uid 1000), 읽기 전용 루트 + tmpfs `/tmp`, `cap_drop: ALL`, `no-new-privileges`, cpu/mem/pids 제한, 포트는 `127.0.0.1:5555`만 게시(cloudflared는 `finance:5555`로 접근). 데이터 파일 0600/디렉터리 0700, 기동 시 `hardenDataPermissions` 스윕. **볼륨 소유자 이관**은 `deploy.sh`가 uid 1000이 아닌 파일을 발견했을 때만(서비스 정지 -> `chown -R 1000:1000` -> 기동) 한 번 한다. 2026-12-18 운영 볼륨에 적용 완료(복사본으로 사전 검증).
- **deploy.sh**: `flock` 락(락 파일은 지우지 않음), 헬스 curl `--max-time 5` + 15회 재시도, 이미지를 커밋 sha 12자리 태그로 빌드·이전 태그 보존. 빌드 실패는 코드만 `git reset --keep`으로 되돌림, 기동/헬스 실패는 이전 이미지로 재기동 + 되돌림 + `failed-sha`. 브랜치는 항상 `finance`(분리 HEAD 없음). 실행 중 자기 자신이 교체돼도 안전하도록 전체가 함수로 감싸져 있다. 테스트: `test/deploy-script.test.mjs`(가짜 docker/curl + 로컬 bare origin). 롤백된 sha는 새 커밋이 올 때까지 재시도하지 않는다. **PAUSE** 파일(`~/.local/state/ochestration_finance/PAUSE`)로 자동배포 전체 정지.
- **수동 TODO(저장소 소유자)**: GitHub에서 `finance` 브랜치 보호(필수 리뷰/서명 커밋/force-push 금지)를 켠다 — 배포가 이 브랜치를 5분마다 자동 반영하므로 push 권한 = 운영 코드 실행 권한이다. 에이전트는 설정할 수 없다.

## Phase 3 운영 기능 (2026-12-18)

- **Rate limit**(`src/rate-limit.mjs`, 인메모리 토큰 버킷): IP별 600/분(`/healthz` 제외), `PUT /api/state` 30/분·`POST /api/imports` 20/시간(IP+사용자). 초과 시 429 + `Retry-After`. IP는 소켓 상대가 사설/도커 대역일 때만 `CF-Connecting-IP`를 신뢰. 환경변수 `RATE_LIMIT_*`로 조정.
- **감사 로그**(`src/audit.mjs`): stdout + `DATA_DIR/audit.log`(0600, 5MB x 5 순환). 이벤트: auth_failure/forbidden/request_rejected/rate_limited(사유 코드만), state_write(revision, 항목 수·증감), import_created(importId, sha256, bytes, 서버가 센 rows), download, orphan_imports, startup, process_fatal. **금액·상호·메모·토큰은 허용 필드 목록 밖이라 기록되지 않는다** — 새 이벤트에 필드를 추가하려면 `ALLOWED`에 넣고 민감하지 않은지 확인.
- **업로드 원자성**: `imports/<user>/.tmp-*`에서 `original.csv`+`meta.json`을 fsync로 완성 후 디렉터리째 rename, 실패 시 이 호출이 만든 임시 디렉터리만 삭제. 쿼터는 실제 디스크 사용량(원본+파생+임시+고아)과 항목 수 기준. `X-Import-Counts`는 참고용(`meta.clientCounts`), 판단에는 서버가 센 `meta.counts.rows`만 쓴다. 기동 시 24시간 넘은 미참조 import와 1시간 넘은 `.tmp-*`를 감사 로그로 **보고만** 한다(삭제 안 함).
- **오류 처리**: 전역 핸들러는 `{error, code}`(5xx는 `requestId`)만 응답, 상세는 서버 로그. `/api/*` 미등록 경로는 JSON 404. 잡히지 않은 예외/거부는 기록 후 exit 1(재시작), SIGTERM은 우아한 종료.
- **테스트 도구**: jsdom은 devDependency(UI 테스트용, 이미지에는 안 들어감). `test/deploy-script.test.mjs`는 리눅스에서 진짜 `flock`, macOS에서는 perl 기반 shim으로 돈다.
