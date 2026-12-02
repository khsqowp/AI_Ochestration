# ARCHITECTURE — 구조/스택

## 스택

| 구성 | 기술 | 버전(확인됨) |
|---|---|---|
| 백엔드 | Spring Boot | 3.4.3, Java 21 (`pom.xml` 선언, 로컬 컴파일은 JDK 22.0.2로도 문제없이 됨) |
| 프론트엔드 | React + TypeScript + Vite | React 19.2.7, Vite 8.1.5 |
| DB | MySQL | 8.4 (Flyway로 스키마 관리, `backend/src/main/resources/db/migration/V1`~`V22`) |
| 워크플로 | n8n | 다이제스트 발송, Slack 알림 등 재시도 필요한 실행 담당 |
| 터널 | cloudflared | `lab.khsqowp1.my` 외부 노출 |
| 컨테이너 | Docker Compose | `docker-compose.yml`(+ `docker-compose.crypto-data.yml`, `docker-compose.trading.yml`) |

**`trading/` 디렉터리는 이 저장소에 지금 존재하지 않는다**(확인됨, `ls trading` → 없음). `CLAUDE.md`에 나오는 `trading/` 언급은 2026-11-28 리눅스 이전 이전의 과거 구조 기록이다 — 지금은 완전히 분리된 `Coin_Trade` 저장소(리눅스 서버)에서만 다룬다. 혼동 말 것, 새로 만들지도 말 것.

## 백엔드 패키지 구조 (`backend/src/main/java/com/orchestration/`)

```
access/      접속 로그, IP 지오로케이션, 엣지 추적
auth/        인증/세션/JWT, 사용자 관리, Role(ADMIN/USER) 모델
calendar/    보안 캘린더 (이벤트/세미나/인시던트 + CTF 자동 수집 — Dreamhack/CTFtime)
cards/       카드 혜택 조회
diag/        진단 도구 백엔드 (Burp History 서버 모드, 네트워크 진단, CVE/PoC, JS 파서, 증거 관리)
dolphin/     로컬 LLM 대화
feedback/    개선 제보(댓글/알림 포함)
files/       원본 파일 감지(FileIntakeService) · Obsidian 아카이브 관리
linkcollect/ 소셜 링크 아카이브 프록시 (ADMIN 전용)
lunch/       점심 룰렛
n8n/         n8n 웹훅 디스패치
notebook/    사용자별 진단 기록판
omakase/     학습 자료(Obsidian 뷰어) 정적 페이지화
orders/      주문 보드
sources/     정보 소스 등록/크롤링/배치 제출 (PM·팀장·수집·검토 파이프라인)
tasks/       에이전트 작업 큐, 아카이브 유지보수, 다이제스트
todo/        할 일 목록
trading/     트레이딩 상태 REST 컨트롤러 (크립토/국장/미장 EM10·VOLREG-R1/모멘텀) — Coin_Trade가 쓰는 파일을 읽기만 함
training/    블랙박스 훈련 시나리오
updates/     업데이트 로그 "본 날짜" 추적 (2026-12-02 신규, 아래 참고)
weather/     실시간 날씨
webhook/     웹훅 캐처 (공개, 로그인 불필요 — 의도적)
```

## 인증 모델

- 쿠키 `orchestration_session` (HttpOnly, `SameSite=Lax`, `Secure`, Domain 미설정 → `lab.khsqowp1.my`에만 스코프). 내용은 HS256 JWT(`JwtService`), 서명 키 env `JWT_SECRET`.
- Role은 `ADMIN`/`USER` 둘뿐(`Role.java`). 프론트는 `AppState` 컨텍스트의 `isAdmin` 불리언으로 분기.
- 백엔드 권한은 **화이트리스트 방식**(`SecurityConfig.java`) — 경로별로 `.requestMatchers(...)`를 명시적으로 안 적으면 **기본값은 `anyRequest().hasRole("ADMIN")`**이다. 새 API를 일반 사용자(ADMIN 아닌 USER 포함)에게 열어주려면 반드시 `SecurityConfig`에 `.authenticated()` 규칙을 명시적으로 추가해야 한다 — 안 하면 조용히 ADMIN 전용이 돼버린다(2026-12-02, `/api/dashboard-updates/**` 추가하면서 실제로 이 패턴 따름).

## 스케줄링 — 알아둬야 할 함정 (2026-12-02 실측으로 확인)

Spring Boot의 `@Scheduled` 기본 스레드 풀 크기는 **1**이다. `application.yml`에 `spring.task.scheduling.pool.size: 10`으로 늘려둔 상태(2026-12-02 추가) — 이게 없으면 `@Scheduled` 메서드 15개(`grep -rl "@Scheduled" backend/src/main/java`로 확인 가능)가 전부 하나의 스레드를 공유해서, 무거운 스케줄 작업(예: `FileIntakeService`의 파일 트리 전체 스캔) 하나가 몇 분씩 그 스레드를 붙잡으면 **다른 모든 스케줄 작업이 그동안 실행 자체가 안 된다**(에러도 안 남, 그냥 조용히 안 돈다). 이 때문에 CTF 캘린더 동기화가 실제로 전혀 안 돌았던 적이 있다 — 자세한 경위는 `TROUBLESHOOTING.md`.

## 트레이딩 상태 조회 패턴

`trading/` 패키지의 각 `*StateController`는 Coin_Trade 쪽이 쓰는 JSON 상태 파일(Docker 공유 볼륨, 경로는 `application.yml`의 `app.trading.*-state-path` env var)을 읽어서 그대로/가공해서 내려준다. `equityHistory`/`positionHistory`/`tradeLog` 같은 긴 배열은 `/state` 응답에서 꼬리(최근 N개)만 잘라서 보낸다(`TradingStateTruncation`, 2026-11-30 추가 — 홈 대시보드가 19.5MB까지 받아오던 문제를 고침). 홈 대시보드 타일은 전체 `/state`가 아니라 가벼운 `/summary` 엔드포인트를 쓴다.

미장 로테이션은 EM10과 VOLREG-R1 두 전략으로 분리돼 있다(`/dashboard/invest/us-em10`, `/dashboard/invest/us-volreg-r1`) — **EM10은 2026-11-30 기준 실제 라이브 러너가 아직 없다**(상태 파일 자체가 없음, 빈 상태로 표시). VOLREG-R1은 라이브.

## 업데이트 알림 시스템 (2026-12-02 신규)

`frontend/src/components/DashboardUpdates.tsx`의 `updates` 배열이 변경 로그의 **유일한 원본**이다. 백엔드(`updates` 패키지, 테이블 `dashboard_update_seen`)는 사용자별로 "어디까지 봤는지" 날짜 하나만 저장한다 — 로그 텍스트 자체는 절대 DB에 중복 저장하지 않는다. 로그인하면 `DashboardUpdatePopup.tsx`가 안 본 날짜의 그룹들을 전부 모아서 한 번에 보여준다. **이 배열에 안 적은 변경은 사용자에게 영원히 안 보인다** — 기능 바꿀 때마다 체크해야 하는 이유는 `CLAUDE.md`의 "기능 변경 시 업데이트 로그 기록 체크리스트" 참고.

## 전체 구조 다이어그램

```mermaid
flowchart TB
    subgraph Frontend["frontend (React + TypeScript)"]
        UI[오피스 대시보드 / 진단 도구 / 트레이딩 대시보드]
    end
    subgraph Backend["backend (Spring Boot)"]
        API[REST API]
        AUTH[인증/세션]
        TASK[에이전트 작업 큐 · 수집 파이프라인]
        TRADE[트레이딩 상태 컨트롤러 — 읽기 전용]
        CAL[보안 캘린더 + CTF 자동 수집]
        UPD[업데이트 본 날짜 추적]
    end
    subgraph Infra["인프라"]
        MYSQL[(MySQL)]
        N8N[n8n]
        CF[cloudflared]
    end
    subgraph CoinTrade["Coin_Trade (별도 저장소, 리눅스 서버)"]
        BOT1[펀딩비 차익거래 실거래]
        BOT2[국장/미장 로테이션 모의]
        BOT3[모멘텀 로테이션 실거래]
    end
    UI <--> API
    API --> AUTH
    API --> TASK
    API --> TRADE
    API --> CAL
    API --> UPD
    TASK --> MYSQL
    CAL -.외부 API.-> DH[dreamhack.io /ctftime.org]
    TRADE -.읽기 전용 볼륨.-> BOT1
    TRADE -.읽기 전용 볼륨.-> BOT2
    TRADE -.읽기 전용 볼륨.-> BOT3
    CF --> UI
```
