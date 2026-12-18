# 구조 요약

## 서버 (Express 5, `src/`)
- `src/index.js` — 기동: 설정 검증(`assertAuthConfig`, 실패 시 listen 전 종료) → 데이터 권한 스윕 → `listen` → 파생 CSV 재시도 스윕 + 고아 import 보고. `uncaughtException`/`unhandledRejection`은 기록 후 비정상 종료(컨테이너 재시작), SIGTERM은 우아한 종료.
- `src/app.mjs` — 미들웨어 순서(중요): 보안 헤더 → 거부 응답 감사 → `/healthz`(공개) → IP별 일반 rate limit → **`requireAdmin` 단일 게이트** → Origin(CSRF) 가드 → 쓰기 경로별 rate limit → `/api` no-store → 라우터 → 정적 파일(HTML no-store) → `/api` JSON 404 → 전역 오류 핸들러. 새 라우트는 반드시 게이트 뒤(`test/gate.test.mjs`가 모든 라우트를 열거해 401/403/ADMIN 허용을 검사하고, 게이트 앞에 등록된 라우트가 `/healthz` 외에 있으면 실패).
- `src/routes/state.mjs` — `GET/PUT /api/state`(revision/If-Match, 검증, 축소 가드, .bak). `src/routes/imports.mjs` — `POST /api/imports`(원본 CSV 보관, 서버가 행 수 계산), `GET /api/imports`, `GET /api/imports/:id/{original,current,deleted}.csv`.
- `src/auth.mjs`(JWT 검증), `src/origin-guard.mjs`, `src/security-headers.mjs`, `src/rate-limit.mjs`(토큰 버킷, CF-Connecting-IP는 사설 피어에서만), `src/audit.mjs`(JSON 라인 감사 로그, 5MB×5 순환, 허용 필드만), `src/error-handler.mjs`+`src/errors.mjs`(타입 있는 HttpError, 500은 requestId만), `src/permissions.mjs`(0600/0700 스윕), `src/encoding.mjs`(UTF-8/CP949 판정).
- `src/db.mjs` — 사용자별 상태 파일(원자적 교체, 롤링 .bak) + `runExclusive(key, fn)` 쓰기 큐. `src/imports-store.mjs` — 업로드(임시 디렉터리+fsync+rename), 사용량 기반 쿼터, 파생 CSV(+실패 시 dirty 표시/재시도), 고아 보고. `src/csv.mjs` — CSV 직렬화(BOM, 따옴표, 수식 주입 방어).
- 클라이언트 동기화: `public/sync.mjs`(revision, 409 병합 재전송, 실패 이벤트) + `public/merge.mjs`(순수 3-way 병합) + `public/sync-banner.mjs`(저장 실패/충돌 배너).

## 데이터 레이아웃 (볼륨 `finance_data` → 컨테이너 `/app/data`)
```
data/<userId>.json                         # 사용자 상태(sanitize된 JSON) + 서버 revision
data/<userId>.json.bak                     # 직전 상태(롤링 1개, 0600)
data/audit.log, audit.log.1..5             # 감사 로그(0600, 5MB 순환)
data/imports/<userId>/<importId>/
  original.csv   # 업로드 원본, 한 번만 기록(0600), 수정·덮어쓰기 없음. 업로드는 imports/<userId>/.tmp-*에서 완성 후 rename
  meta.json      # importId, 표시용 파일명, uploadedAt, sha256, bytes, counts, encoding
  baseline.json  # 이 업로드로 생긴 항목의 최초 모습(한 번만 기록)
  last.json      # 마지막 재생성 시점의 항목(삭제 로그에 '마지막 값'을 남기기 위한 보조)
  dirty.json     # 파생 CSV 재생성 실패 표시(성공하면 삭제 — 앱이 지우는 유일한 파일)
  current.csv    # 상태에서 파생(수정/삭제/분류 변경 반영, 수정여부 Y/N)
  deleted.csv, deleted.json   # 삭제된 항목(deletedAt 포함, 추가만 됨)
```
앱 코드는 사용자 데이터 파일을 삭제하지 않는다(`dirty.json` 표시 파일만 예외). 사용자당 상한: 500개 / 200MB(`IMPORT_MAX_COUNT`, `IMPORT_MAX_BYTES`로 조정). **백업**: `finance_data` 볼륨 전체를 백업한다(예: `docker run --rm -v finance_data:/d -v "$PWD":/b alpine tar czf /b/finance_data.tgz -C /d .`). 볼륨은 `docker compose up -d --build`로 지워지지 않는다(`down -v` 금지).

## 클라이언트 (`public/test/`)
- 순수 로직(DOM 없음, node 테스트 대상): `model.mjs`(집계·KST·주/월), `allocation.mjs`, `csv-import.mjs`, `settings.mjs`(상태 변경 함수들), `../merchant.mjs`(상호 정규화·규칙), `dialogs/helpers.mjs`, `dialogs/upload.mjs`.
- 상태: `lib/store.mjs` — `get/update/subscribe`; `update`가 sanitize + `queueSync`를 처리(다른 코드는 sync를 직접 만지지 않는다).
- 렌더: `app.mjs`가 `widgets/registry.mjs`를 순회해 패널을 그린다.

### 위젯 추가
1. `public/test/widgets/<id>.mjs`에 `export default { id, title, area, compute(state, ctx), render(el, data, ctx) }` 작성(DOM은 `lib/dom.mjs`의 `h()/svg()`만, innerHTML 금지). `area`: `kpis` | `row-a` | `row-b` | `row-c`.
2. 필요한 값은 `model.mjs`의 `buildDashboard`(순수 함수)에 추가하고 테스트를 단다.
3. `widgets/registry.mjs` 배열에 한 줄 추가.

### 설정 섹션 추가
`settings/<id>.mjs`에 `export default { id, title, render(el, { store, ctx, close }) }` 작성 후 `settings/registry.mjs`에 한 줄 추가. 변경은 `settings.mjs`의 순수 함수 + `store.update`로.

### API 라우트 추가
`src/routes/<name>.mjs`에서 `express.Router()`를 export하고 `src/app.mjs`의 게이트 **뒤**에서 `app.use`. `test/gate.test.mjs`가 자동으로 새 라우트를 검사한다. 응답에 개인 데이터가 있으면 `Cache-Control: private, no-store`(`/api/*`는 자동).

## 상태 스키마에 선택 필드 추가하는 법
1. `public/persistence.mjs`의 `sanitizeState`/`sanitizeTransactions`에서 **유효할 때만** 출력에 포함(없으면 키 자체를 만들지 않아 기존 데이터가 그대로 로드된다). 길이/행 수 상한을 둔다. `hasSanitizationLoss`가 새 필드를 손실로 판정하지 않는지 확인.
2. 메인 앱은 `sanitizeState`를 거쳐 저장하므로 자동 보존된다. 메인 앱이 객체를 새로 조립하는 곳이 있다면 `{...기존, ...새값}`로 확장 필드를 보존.
3. 테스트: 옛 상태 불변, 유효값 유지, 잘못된 값 제거, 두 번 sanitize해도 동일(멱등), 복구 경로(loadStateWithRecovery) 미발동.
