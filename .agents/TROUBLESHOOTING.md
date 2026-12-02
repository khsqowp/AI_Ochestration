# TROUBLESHOOTING — 과거 장애/버그와 해결법

실측 기반(로그, 쿼리 결과로 직접 확인한 것)만 "확인됨"으로 표기.

## Codex 1회 예약 커밋이 예정 시각에 실행되지 않음 (2026-12-02, 수동 1회 완료)

**증상**: 05:30 KST에 예약된 `Ochestration 1회 검증 커밋·푸시`가 실행된 뒤에도 작업 트리가 dirty였고 HEAD/원격 SHA가 그대로였다. **확인**: 약 05:32 KST에 Git 커밋/푸시 프로세스가 없음을 조회하고, 예약 자동화 결과가 생성되지 않은 상태를 확인했다. **조치**: 직전 전체 테스트와 diff/branch/원격 SHA를 다시 확인한 뒤 감사 파일만 명시적으로 스테이징해 단 한 번 커밋·푸시하고, 로컬 HEAD와 `origin/main` 일치를 검증했다. 커밋 `59b318be65a022e2f5915146a8cb42657f8a5f02`. 자동화가 늦게 실행될 수 있으므로 수동 대체 전에 반드시 프로세스/HEAD/status를 확인하고, 중복 커밋은 만들지 않는다.

## Burp History 동시 업로드와 저장 한도 (2026-12-02, 제한 구현됨)

단일 파일 최대 크기만 검사하면 동시 청크 업로드·파싱으로 디스크 저장량 한도를 넘을 수 있다. 현재 코드(`59b318b`)는 파일 512 MiB, 전체 본문 저장 2 GiB, in-flight `UPLOADING`/`PARSING` 예약량을 DB guard row 잠금 안에서 함께 계산한다. 사용자별 업로드/파싱 동시성도 제한한다. 파일 단위 parse/delete 잠금은 JVM 프로세스 안에서만 동작하므로 다중 API 인스턴스 간 조정 수단으로 간주하지 않는다. 여러 인스턴스 배포 전에는 이 동작을 분산 잠금 또는 DB 상태 전이로 보강하고 실제 통합 테스트해야 한다.

## CTF 캘린더가 전혀 수집되지 않음 (2026-12-02, 해결됨)

**증상**: `/dashboard`에 CTF 일정이 안 쌓임. 3단 원인이 겹쳐 있었음(확인됨):

1. **스케줄러 자체가 안 돎**: Spring Boot 기본 스케줄러 스레드 풀이 1개(`spring.task.scheduling.pool.size` 미설정). `FileIntakeService.discoverNewOriginals()`가 재시작마다 `lastScanAt`이 `EPOCH`로 리셋되면서 `burp-history-bodies/` 밑 30만 6천여 개 파일을 파일 1개당 DB 쿼리 1번씩 돌며 재스캔, 그 하나뿐인 스레드를 5분 넘게 붙잡음 → `CtfCalendarSyncService`가 큐에 걸려 있어도 영원히 차례가 안 옴. **진단**: 컨테이너 안에서 `kill -3 1` → `docker logs`로 JVM 스레드 덤프 받아서 `scheduling-1` 스레드가 `FileIntakeService.enqueueIfNew`의 MySQL 쿼리에 멈춰 있는 걸 직접 확인. **수정**: `application.yml`에 `spring.task.scheduling.pool.size: 10` 추가. 근본 원인(파일마다 개별 쿼리)도 별도로 고침 — `FileIntakeRepository.findExistingSourcePaths`로 1000개씩 배치 조회하도록 변경.
2. **Dreamhack 소스가 항상 0건**: `DreamhackCtfEventSource`가 실제 사이트와 맞지 않는 HTML 파싱 방식을 쓰고 있었음 — `DECISIONS.md` 참고. `https://dreamhack.io/api/v1/ctf/ctfs/` API로 교체.
3. **CTFtime 소스가 insert마다 실패**: `security_calendar_events.category` 컬럼이 운영 DB에서 실제로는 MySQL 네이티브 `ENUM('EVENT','INCIDENT','SEMINAR')`였는데(`SHOW COLUMNS`로 확인), `SecurityCalendarCategory.CTF`를 추가할 때 이 ENUM 자체를 넓히는 마이그레이션을 안 넣었음 → 매번 `JpaSystemException: Data truncated for column 'category'`로 insert 실패(로그에서 직접 확인). `V21__add_ctf_category_enum_value.sql`로 `MODIFY COLUMN category ENUM(...,'CTF')` 추가해서 해결. **교훈**: Java enum에 값 추가 == DB 스키마 변경이 필요한 경우가 많다, 특히 컬럼이 네이티브 ENUM일 때 — `@Enumerated(STRING) @Column(length=20)`만 보고 VARCHAR라고 가정하면 안 됨. 실제 컬럼 타입은 `SHOW COLUMNS`로 확인.

**검증 커맨드** (다음에 비슷한 걸 확인할 때):
```bash
docker logs ochestration-api-1 --since 5m | grep -i 'ctf_sync\|exception'
docker exec ochestration-mysql-1 mysql -u<user> -p'<pw>' orchestration -e "SHOW COLUMNS FROM security_calendar_events LIKE 'category';"
```

## SSH로 리눅스 서버가 안 붙음

Mac이 집 LAN 밖이거나 Tailscale이 꺼져 있으면 `ssh linuxserver`도 Tailscale 호스트명도 둘 다 타임아웃/DNS 실패한다. **해결**: Tailscale 켜고, 호스트명 직접 쓸 땐 `-i ~/.ssh/id_ed25519_linuxserver noroot@noroot.tail436a47.ts.net`로 유저/키 명시(기본 유저로 시도하면 `Permission denied`).

## Codex 샌드박스에서 Playwright/HTTP 서버 바인딩 실패

`--sandbox workspace-write`(기본값)는 네트워크/로컬 포트 바인딩을 전부 막아서 `vite`/Playwright가 `EPERM: operation not permitted 127.0.0.1`로 죽는다. UI 동작 검증이 필요한 작업은 Codex 바깥(호출한 세션 쪽)에서 직접 Playwright로 확인해야 한다 — Codex 자신의 "확인 못 함"/부분 검증 보고를 최종 검증으로 믿지 않는다.

## `npm run build`가 매번 무관한 파일을 바꿔놓음

`frontend/public/build-info.json`, `frontend/scripts/omakase-dates.json`이 빌드 시 타임스탬프로 재생성된다 — 실제 코드 변경이 없어도 `git status`에 뜬다. 커밋 전에 `git checkout -- frontend/public/build-info.json frontend/scripts/omakase-dates.json`로 되돌려서 노이즈 커밋 방지.

## MySQL 접속 거부 (`Access denied`)

`docker exec ochestration-mysql-1 mysql -uroot -p$MYSQL_ROOT_PASSWORD` 식으로 셸 안에서 env var 치환을 기대하면, 그 치환은 **호스트 셸**에서 일어나고 컨테이너 안에는 그 변수가 없어서 빈 비밀번호로 시도되다가 실패한다. 먼저 `docker exec ochestration-api-1 env | grep -i MYSQL`로 실제 값을 확인하고 리터럴로 다시 넣거나, `orchestrator`(root 아닌 앱 계정)로 접속하면 충분한 경우가 많다.
