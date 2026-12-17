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
- 여러 기기에서 동시에 다르게 고치는 충돌 처리는 없음(단순 마지막 저장이 이김) — 개인 단일 사용자 도구라 지금은 그걸로 충분하다고 판단.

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

## /test 가계부 대시보드 (2026-12-17)

- `public/test/` (index.html, test.css, test.mjs=UI, model.mjs=집계, csv-import.mjs=CSV, data.mjs=샘플). **ADMIN 전용**: 기존 `requireAdmin` 뒤 `express.static`으로 서빙(무쿠키 401, USER 403). `/test`는 `/test/`로 리다이렉트.
- 실데이터: `GET /api/state`(sync.mjs `loadDashboardState`) → `sanitizeState`. 모든 수정은 `queueSync`로 `PUT /api/state`. localStorage 안 씀. "샘플 보기" 토글은 data.mjs 샘플을 읽기 전용으로 보여준다. 401/403/네트워크 오류 화면 있음. DOM은 textContent로만 구성(innerHTML 미사용).
- 매핑: 월급=`salary`; 투자 분배 기본값=메인 페이지 월급 계획과 동일한 `allocateSalary` 4개 버킷(저축투자40/비상금5/문화5/생활50, 내림). 사용자가 "설정 연동" 다이얼로그에서 행 추가/삭제/이름/비율(소수 1자리, 합계 정확히 100)을 저장하면 선택 필드 `state.dashboardAllocation:[{id,name,percent}]`(최대 12행, 이름 30자)에 영구 저장되어 월급 계획 비율을 더 이상 따라가지 않음(금액=floor(월급×%), 잔여는 미배정). "기본값으로 되돌리기"는 필드를 삭제. 필드가 없거나 합계≠100이면 sanitize가 생략=기본값. 메인 앱은 sanitizeState를 거치므로 이 필드를 보존; 월 고정액=`monthlyExpenses` 합; 연회비 KPI=`annualExpenses` 합/12(올림), 패널엔 연 금액+월 적립; 지출/도넛/월별추이/최근 10건=선택 월의 `type:'expense'` 거래(더치페이는 내 몫 기준, `summarizeLedger`·`transactionShare`); 금일=KST 오늘, 금주=KST 월~일; 월 선택은 화면 로컬 상태(저장 안 함).
- 거래 선택 필드(하위 호환, 없어도 됨): `time`("HH:MM"), `splitCount`(정수 2~20, 더치페이 인원; 내 몫=round(amount/N), 표시 "1/N (₩몫)"). `sanitizeTransactions`가 유효할 때만 보존, 기존 v4 데이터는 그대로 로드. 메인 앱 거래 수정은 이 필드를 보존한다(`{...기존, ...새값}`). 메인 앱 원장 목록의 금액 표시는 전체 금액이고 합계는 내 몫이다.
- CSV 업로드(브라우저에서만 파싱): UTF-8, 실패 시 EUC-KR/CP949. 헤더 자동 탐지(날짜/이용일자/거래일자…, 상호/가맹점/가맹점명…, 금액/이용금액…, 선택: 시간·분류/카테고리). 금액 `12,000원`/`₩`/괄호·음수 처리(음수=환불은 제외), 날짜+상호+금액 중복은 건너뜀, 알 수 없는 카테고리는 '기타 지출'. 미리보기 후 확정해야 추가.
- 테스트: `test/dashboard-model.test.mjs`, `test/csv-import.test.mjs`, `test/dashboard-sample.test.mjs`(HTTP 401/200/403), persistence/calculator/sync 추가분.
