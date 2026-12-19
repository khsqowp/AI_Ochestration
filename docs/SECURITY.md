# 보안 문서 (2026-12-18 하드닝 이후)

이 앱(`finance.khsqowp1.my`)은 ADMIN 한 명이 쓰는 개인 금융 도구다. 인증은 Ochestration 메인 앱이 발급한 `orchestration_session` JWT를 같은 `JWT_SECRET`으로 검증하는 것이 전부이고, 모든 라우트(정적 파일 포함)는 `/healthz`를 뺀 전부가 ADMIN 게이트 뒤에 있다.

## 주통기(주요정보통신기반시설) 웹 점검 항목 대응

> 공식 항목 코드 번호는 점검 시트마다 달라 임의로 붙이지 않았다. 아래는 **범주명 기준**이며, 코드 번호는 사용자의 점검 시트와 대조해서 채울 것. "증거"는 `npm test`가 강제하는 테스트 파일이다.

| 범주 | 상태 | 대응 / 증거 |
|---|---|---|
| 크로스사이트 스크립팅(XSS) | 대응 | `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`/인라인 핸들러 전면 금지(정적 검사) + 적대적 상태로 루트 페이지 렌더 검사. CSP `script-src 'self'`. `test/xss.test.mjs`, `test/security-headers.test.mjs` |
| SQL/NoSQL/OS 명령 인젝션 | 해당 없음 | DB·셸 호출 없음(JSON 파일 저장). 경로에 들어가는 값은 UUID 정규식/ID 문법 검증 후만 사용 |
| 경로 조작(디렉터리 트래버설)·파일 다운로드 | 대응 | `importDir` UUID 검증 + `startsWith(base)`, 파일명은 응답 헤더에서 서버 생성 이름만, `kind`는 Map 조회. `test/server-imports.test.mjs`, `test/imports-store.test.mjs` |
| 파일 업로드 | 대응 | 5MB, 텍스트(UTF-8/CP949)만, 엄격 Content-Type, 원본 `wx` 한 번만 기록(0600), 사용량 기반 쿼터, 원자적 쓰기. `test/imports-store.test.mjs`, `test/origin-guard.test.mjs` |
| CSV(수식) 인젝션 | 대응 | 서버가 만드는 모든 CSV는 `= + - @ TAB CR` 앞에 `'`. `test/server-imports.test.mjs` |
| 크로스사이트 요청 위조(CSRF) | 대응 | `SameSite=Lax` 쿠키 + 쓰기 요청 Sec-Fetch-Site/Origin 검사(403 `bad origin`), JSON/CSV Content-Type 강제. `test/origin-guard.test.mjs` |
| 인증/세션 관리 | 대응 | HS256/384/512만, `exp` 필수(+8일 상한), `sub` 문법·`role` 검증, 시크릿 32바이트 미만이면 기동 거부. 쿠키 속성은 메인 앱(HttpOnly, Secure, SameSite=Lax, Domain=.khsqowp1.my). `test/auth-hardening.test.mjs`, `test/process.test.mjs` |
| 불충분한 인가 | 대응 | `requireAdmin` 단일 게이트, 사용자별 데이터 디렉터리 분리, 라우트 열거 테스트. `test/gate.test.mjs` |
| 정보 노출(에러/서버 정보) | 대응 | `X-Powered-By` 제거, 5xx는 `{error, code, requestId}`만(스택·경로 비노출), 설정 오류는 일반 문구. `test/error-handler.test.mjs`, `test/auth-hardening.test.mjs` |
| 보안 헤더 | 대응 | CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, COOP, HSTS(https일 때), HTML no-store. `test/security-headers.test.mjs`, 헤드리스 Chrome에서 CSP 위반 0건 확인 |
| 전송 구간 암호화 | 대응(인프라) | Cloudflare 터널 TLS, HSTS 15552000s(`X-Forwarded-Proto=https`일 때). 컨테이너 포트는 `127.0.0.1`에만 게시 |
| 자동화 공격/DoS 방어 | 대응 | IP별 600/분, 상태 쓰기 30/분, 업로드 20/시간(IP+사용자), 429+`Retry-After`. 본문 크기 제한(상태 10MB, 업로드 5MB). `test/rate-limit.test.mjs` |
| 로깅/감사 | 대응 | 인증 실패·403·상태 쓰기(revision, 항목 증감)·업로드(sha256, 크기, 행 수)·다운로드·rate limit·기동 설정 문제. 금액/상호/토큰은 허용 필드 목록 밖이라 기록 불가. `test/audit.test.mjs`, `test/audit-http.test.mjs` |
| 데이터 무결성(동시 수정/덮어쓰기) | 대응 | revision + If-Match(409), 롤링 `.bak`, 50% 축소 가드, 클라이언트 3-way 병합, 저장 실패 배너. `test/state-route.test.mjs`, `test/merge.test.mjs`, `test/sync-revision.test.mjs` |
| 저장 데이터 보호 | 대응 | 파일 0600/디렉터리 0700, 기동 시 스윕, 비root 컨테이너, 읽기 전용 루트. `test/permissions.test.mjs` |
| 컨테이너/배포 | 대응 | `cap_drop: ALL`, `no-new-privileges`, tmpfs, 리소스 제한, flock 배포 락, 실패 시 이미지·코드 롤백. `test/deploy-script.test.mjs` |
| 불필요한 HTTP 메서드/디렉터리 인덱싱 | 대응 | 라우트가 열거된 것만 응답(그 외 404 JSON), `express.static`은 인덱스 목록을 만들지 않는다 |
| 의존성 취약점 | 대응 | `npm audit --omit=dev` 0건(2026-12-18), 런타임 의존성은 express/jsonwebtoken 두 개, jsdom은 devDependency(이미지에 안 들어감) |
| 소스 저장소 보호(배포 무결성) | **미완 — 수동** | GitHub `finance` 브랜치 보호는 저장소 소유자만 설정 가능(아래 TODO) |

## 환경변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `JWT_SECRET` | (필수) | 메인 앱과 동일. 32바이트 미만/없음이면 프로세스가 기동하지 않음 |
| `PORT` | 5555 | |
| `DATA_DIR` | `/app/data`(컨테이너) | 볼륨 마운트 위치 |
| `PUBLIC_ORIGIN` | `https://finance.khsqowp1.my` | Origin 가드의 허용 출처(기본) |
| `ALLOWED_ORIGINS` | (없음) | 쉼표 구분 출처 목록. 있으면 `PUBLIC_ORIGIN`보다 우선 |
| `IMPORT_MAX_COUNT` / `IMPORT_MAX_BYTES` | 500 / 200MB | 사용자별 업로드 쿼터(임시·파생·고아 포함 실제 사용량 기준) |
| `RATE_LIMIT_GENERAL_PER_MIN` / `RATE_LIMIT_STATE_PUT_PER_MIN` / `RATE_LIMIT_IMPORT_POST_PER_HOUR` | 600 / 30 / 20 | |
| `AUDIT_MAX_BYTES` / `AUDIT_KEEP` | 5MB / 5 | 감사 로그 순환 |
| `IMAGE_TAG` | latest | deploy.sh가 커밋 sha 12자리로 설정 |
| deploy.sh 전용 | | `DEPLOY_LOG`, `DEPLOY_STATE_DIR`, `HEALTH_URL`, `DATA_VOLUME`(기본 `ochestration_finance_finance_data`), `CHOWN_IMAGE`(기본 `alpine:latest`) |

## 운영 메모

**배포/롤백.** `main`이 아니라 `origin/finance`를 cron(5분)이 pull한다. 빌드 실패 → 코드만 `git reset --keep`으로 되돌림(서비스 무중단). 기동/헬스 실패 → `IMAGE_TAG=<이전 sha>`로 이전 이미지 재기동 + 코드 되돌림. 어느 쪽이든 `~/.local/state/ochestration_finance/failed-sha`에 기록되어 새 커밋이 올 때까지 재시도하지 않는다. 수동 정지는 같은 디렉터리에 `PAUSE` 파일. 로그 `~/logs/host/finance-deploy.log`. 롤백 이미지는 최근 5개 sha 태그만 유지.

**볼륨 소유자.** 컨테이너는 uid 1000. 예전 root 소유 볼륨은 `deploy.sh`가 소유자가 다른 파일을 발견할 때만 서비스를 멈추고 `chown -R 1000:1000`을 한다(멱등, 로그에 `MIGRATE`). 수동으로 필요하면: `docker compose stop finance && docker run --rm --pull=never -v ochestration_finance_finance_data:/data alpine:latest chown -R 1000:1000 /data`.

**백업/복원.** `scripts/backup_nas.sh`(매일 03:40, NAS, sha256 검증)가 볼륨 전체를 tgz로 만든다(`.env` 제외). 복원: (1) `docker compose stop finance` (2) 볼륨에 풀기 `docker run --rm --pull=never -v ochestration_finance_finance_data:/data -v /mnt/nas/Ochestration/site/finance:/in:ro alpine:latest sh -c 'cd /data && tar xzf /in/<파일>.tgz'` (3) **권한 복구** `chown -R 1000:1000 /data && find /data -type d -exec chmod 700 {} + && find /data -type f -exec chmod 600 {} +` (아카이브에 담긴 권한/소유자가 그대로 복원되지만 수동 복사본은 달라질 수 있다) (4) `docker compose up -d --no-build`. 파일 하나만 되돌릴 땐 서비스를 멈춘 뒤 `<userId>.json.bak`을 `<userId>.json`으로 복사한다 — 복원본의 revision이 더 낮으므로 열려 있는 탭은 409 -> 병합 경로를 탄다(충돌 시 새로고침). **`docker compose down -v` 금지(볼륨 삭제).**

**감사 로그 보기.** `docker logs ochestration_finance-finance-1` (stdout) 또는 볼륨의 `audit.log`. 한 줄이 JSON 하나이므로 `jq`로 필터한다.

**저장소 수동 TODO(소유자 전용).** GitHub 저장소의 `finance` 브랜치에 보호 규칙을 켠다: PR 필수, 서명 커밋 권장, force-push·삭제 금지. 이 브랜치에 push되면 5분 안에 운영에 반영되므로 push 권한이 곧 운영 코드 실행 권한이다. 에이전트는 이 설정을 할 수 없다.

## 알려진 한계 / 의도된 선택

- 한 요청에서 거래가 50% 넘게 줄어드는 저장 차단은 이전 거래 10건 이상일 때만 적용한다(작은 장부의 정상 삭제를 막지 않기 위해).
- 병합 불가 충돌은 자동 해결하지 않고 사용자에게 보여준다(덮어쓰기 금지가 우선).
- rate limit은 프로세스 메모리 기준이라 재시작하면 초기화되고 인스턴스가 하나일 때만 정확하다.
- 라이브 ADMIN 세션으로의 종단 검증은 에이전트가 할 수 없었다(토큰 발급 비밀 접근 금지). 테스트와 복사 볼륨 검증으로 대체했다.
