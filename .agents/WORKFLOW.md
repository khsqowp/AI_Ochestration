# WORKFLOW — 개발/테스트/배포 절차

## 기본 작업 루프 (이 저장소에서 실제로 쓰이는 방식)

1. **조사**: 코드 읽고 원인/영향 범위 파악(가능하면 실제 재현 — curl로 외부 API 직접 확인, SSH로 서버 로그 직접 확인 등, 추측으로 끝내지 않기).
2. **구현 위임**: 실제 코드 변경은 Codex 에이전트에게 명세(`.md` 스펙 파일)로 위임하는 경우가 많다. 샌드박스는 기본 `--sandbox workspace-write`(네트워크/포트 바인딩 전부 차단, 보통의 코드 수정은 이걸로 충분)로 시작하고, SSH 접속·외부 API 호출처럼 네트워크가 실제로 필요한 작업만 `--sandbox danger-full-access`로 올린다: `codex exec --sandbox workspace-write -C /Users/user/CODE/Ochestration "$(cat spec.md)"`. 사용자가 이 위임 방식을 선호함(`DECISIONS.md` 참고).
3. **독립 검증 (필수, Codex 자가 보고를 그대로 믿지 않음)**:
   - 백엔드: `cd backend && JAVA_HOME=$(/usr/libexec/java_home -v 22.0.2) mvn -q compile`, 관련 테스트 `mvn -q -Dtest=XxxTest test`. (로컬 Mac엔 JDK 21이 안 깔려 있을 수 있어 22.0.2로 컴파일하는 것 — `pom.xml`은 21을 선언하고, 실제 운영 빌드/런타임은 `backend/Dockerfile`이 `eclipse-temurin:21`을 명시해서 쓴다. 둘 다 호환되게 동작함이 확인됨, 로컬 검증 결과가 운영 결과와 다를 걸 걱정할 필요 없음.)
   - 프론트엔드: `cd frontend && npx tsc --noEmit`, `npm run build`, 단위 테스트가 있는 변경이면 `npm run test`(vitest).
   - 로컬에서 전체 스택을 띄워서 수동 확인하려면 `docker compose up --build`(루트 `README.md`의 "빠르게 시작하기" 참고) — `trading/` 디렉터리를 안 클론해도 `api`/`web`은 빈 트레이딩 상태로 정상 동작한다.
   - 필요한 환경변수 목록은 `.env.example` 참고(`JWT_SECRET`, `SPRING_DATASOURCE_*`, `SLACK_WEBHOOK_URL` 등) — 실제 값은 서버의 `.env`/Docker 환경에서만, 절대 문서에 적지 않는다.
   - UI 동작까지 확인해야 하면 Playwright 스크래치 하네스(`frontend/pw-scratch.html`+`pw-scratch-entry.tsx`, 컴포넌트를 직접 `createRoot`로 마운트하고 `window.fetch` 모킹) — **Codex의 샌드박스는 포트 바인딩이 막혀 있어 Playwright를 못 돌린다**(`EPERM 127.0.0.1`), 그래서 이 검증은 Codex 바깥에서 직접 해야 한다. 끝나면 스크래치 파일은 지우고 커밋하지 않는다.
4. **커밋/푸시**: 변경 완료 후 묻지 않고 바로 commit+push (사용자 선호, `DECISIONS.md`). 빌드 산출물(`frontend/public/build-info.json`, `frontend/scripts/omakase-dates.json`)은 `npm run build`가 매번 재생성하므로 실제 코드 변경 없이 타임스탬프만 바뀌었으면 `git checkout --`로 되돌리고 커밋에서 뺀다.
5. **배포 확인**: `git push origin main` 후 자동배포가 최대 5분 내 반영(`INFRA.md`). 서버 쪽 동작까지 확인이 필요하면 SSH로 직접 로그/DB 조회(`INFRA.md`의 커맨드).

## 업데이트 로그 체크리스트 (빼먹으면 안 됨)

커밋 전에 항상: 이 변경이 ADMIN 전용이 아니라 일반 로그인 사용자도 체감하는 변경이면 `frontend/src/components/DashboardUpdates.tsx`의 `updates` 배열에 오늘 날짜로 기록한다. 이게 로그인 시 뜨는 1회성 업데이트 팝업의 유일한 데이터 원본이다 — 빼먹으면 그 변경은 사용자에게 영원히 안 보인다. 전체 규칙은 `CLAUDE.md`의 해당 섹션.

## 테스트 현황 (실측, 2026-12-02)

- 백엔드: JUnit5 + Mockito, 74개 테스트 파일(`find backend/src/test -name "*.java" | wc -l`). **`@SpringBootTest`를 쓰는 테스트가 현재 0개다** — 즉 실제 MySQL 스키마/Flyway 마이그레이션에 대해 검증하는 통합 테스트가 없다. 이게 2026-12-02에 CTF 카테고리 ENUM 불일치(`Data truncated for column 'category'`)가 `mvn test`를 전부 통과하고도 운영에서 터진 직접적인 원인이다(`TROUBLESHOOTING.md`). 스키마에 영향 주는 변경을 할 때는 **단위 테스트 통과를 스키마 정합성의 증거로 쓰지 말 것** — 가능하면 실제 서버 DB에 `SHOW COLUMNS`로 직접 확인.
- 프론트엔드: `vitest`(일부), 주로 `tsc --noEmit` + 수동/Playwright 검증 위주.

### 2026-12-02 보안·로직 감사 커밋의 검증 기록 (`59b318b`, 역사적 결과)

- 실행: 백엔드 `JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home PATH=/opt/homebrew/opt/openjdk@21/bin:/opt/homebrew/bin:/usr/bin:/bin /opt/homebrew/bin/mvn -o test`; 결과 374 tests, 0 failures/errors.
- 실행: 프론트엔드 `npm test -- --run` 14개 파일/109 tests 통과, 뒤이어 `npx tsc -b --pretty false` 통과.
- `docker compose --env-file /dev/null -f ops/linux/docker-compose.logging.yml config --quiet`와 `git diff --check` 통과. 같은 시점의 `npm run build`도 통과했으나 번들 크기 500 KiB 초과 경고와 Box2D의 브라우저 외부화 경고가 남았다. 이 결과들은 뒤에 추가된 CTF·파일 탐색 변경까지 검증하지 않는다.
- 05:30 KST에 예약한 Codex 1회 자동화가 예정 시각에 실행되지 않았다. 실행 중인 Git 프로세스가 없음을 확인하고 약 05:32 KST에 수동으로 단일 커밋/푸시한 뒤 로컬·원격 SHA를 대조했다. 예약은 성공을 보장하지 않으므로 반드시 결과를 확인하고, 실행 중인 작업이 있을 때 수동 재실행하지 않는다.
- 이 감사는 Linux 운영 서버, 실제 MySQL V20 적용, Nginx 런타임, 운영 `.env`/인증 설정을 검사하지 않았다. 푸시 성공은 자동배포 또는 운영 정상화의 증거가 아니다.

## 커밋 메시지

Conventional commits 스타일(`feat:`, `fix:`, `perf:`, `docs:`, `test:` 등) + 본문에 "왜"를 설명. Claude Code 세션은 끝에 attribution trailer(`Co-Authored-By:`, `Claude-Session:`)를 붙이는 관례가 있는데, **그 줄의 정확한 내용(모델명, 세션 URL)은 매 세션의 시스템 안내에서 그때그때 주어진다** — 여기에 고정된 값을 적어두면 금방 틀린 정보가 된다, 하드코딩하지 말고 그 세션 시작 시 받은 값을 그대로 쓸 것. Codex CLI/Gemini CLI는 이런 trailer 관례가 없다 — 각자 도구의 기본 커밋 스타일을 따르면 된다.

## Git 안전 규칙

- `git add -A`/`git add .` 쓰지 않고 파일 명시해서 add(비밀/빌드산물 섞여 들어가는 것 방지).
- 강제 push, `reset --hard`, hook 스킵(`--no-verify`) 등은 사용자가 명시적으로 요청하지 않으면 안 함.
- 세션이 겹쳐 작업할 수 있으니(다른 Claude 세션, Codex, 사용자 직접) `git status`/`git diff`로 실제 변경분을 매번 확인 — 특히 Codex가 "안 건드렸다"고 보고해도 `git status`로 직접 재확인한다(실제로 2026-11-30에 Codex가 스크래치 파일을 남겨놓고 안 건드렸다고 보고한 사례 있음).
