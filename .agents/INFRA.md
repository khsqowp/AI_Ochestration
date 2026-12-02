# INFRA — 서버/배포/운영

## 서버 접속

| 호스트 | 용도 | 접속 |
|---|---|---|
| `linuxserver` (192.168.0.12) | 운영 서버, 전체 Docker 스택 | `ssh linuxserver` (내부 LAN, SSH 설정에 `User noroot`, `IdentityFile ~/.ssh/id_ed25519_linuxserver`) |
| `noroot.tail436a47.ts.net` | 같은 서버, Tailscale 경유(LAN 밖에서) | `ssh -i ~/.ssh/id_ed25519_linuxserver noroot@noroot.tail436a47.ts.net` |

**실측 함정(2026-12-02):** Mac이 LAN 밖에 있고 Tailscale이 꺼져 있으면 `linuxserver` alias도, Tailscale 호스트명도 둘 다 연결 안 된다(타임아웃/DNS 실패). Tailscale을 켜야 함. 또한 Tailscale 호스트명에 처음 접속할 때는 `ssh` 기본 유저(`user`)로 시도하면 `Permission denied`가 난다 — **반드시 `-i ~/.ssh/id_ed25519_linuxserver noroot@...`로 유저/키를 명시**해야 한다(`~/.ssh/config`의 `linuxserver` alias는 이 두 값을 미리 넣어주지만 Tailscale 호스트명 직접 접속은 별도 지정 필요).

리눅스 재부팅 직후엔 올라오는 데 1~2분 걸림(ARP incomplete/ping 실패해도 재시도).

## Docker 구성 (compose 프로젝트명 `ochestration`)

주요 서비스(컨테이너 이름은 `ochestration-<서비스>-1`):
- `api` — Spring Boot 백엔드 (`ochestration-api-1`)
- `web` — nginx, React 빌드 산출물 서빙 (`ochestration-web-1`)
- `mysql` — MySQL 8.4 (`ochestration-mysql-1`)
- `n8n` — 워크플로 (`ochestration-n8n-1`)
- `cloudflared` — 터널 (`ochestration-cloudflared-1`)
- `games` — 공개 게임/도구 모음
- `db-backup` — DB 백업 사이드카
- `ochestration-trading-*` 다수 — Coin_Trade 쪽 트레이딩 컨테이너들(`trading-us-rotation`, `trading-kr-rotation`, `trading-momentum-rotation`, `trading-coin-swing6`, `trading-paper-funding-arb` 등). **이 저장소의 배포가 이것들을 재시작시키면 안 된다** — 자동배포 스크립트가 의도적으로 분리해둠(아래).
- `ochestration_finance-finance-1` — 별도 repo, 같이 떠 있을 뿐 이 compose 프로젝트 소속 아님

DB 접속(비밀번호는 여기 적지 않는다 — 컨테이너 env에서 직접 조회):
```bash
docker exec ochestration-api-1 env | grep -i 'DB_\|MYSQL\|DATASOURCE'   # 변수 이름/유저명 확인
docker exec ochestration-mysql-1 mysql -u<SPRING_DATASOURCE_USERNAME값> -p'<SPRING_DATASOURCE_PASSWORD값>' orchestration
```

## Cloudflare / 도메인 (khsqowp1.my)

- Zone ID `c78c04d4128f3768b1a7b193c897ae7f`, 무료 플랜.
- Tunnel "Ochestration"(ID `cc985378-6620-4fc0-a7b2-876083169cd4`), TUNNEL_TOKEN 방식 — 라우팅은 **Cloudflare 대시보드**(Networking → Tunnels → Routes)에서 관리, 로컬 `config.yml` 아님.
- 라우트: `lab.khsqowp1.my`(메인, `web:80`), `finance.khsqowp1.my`(별도 repo), `artex.khsqowp1.my`(정지 상태).
- cloudflared는 compose의 `app` 네트워크(`ochestration_app`) 안에서 돈다 — Service URL에 `localhost:포트` 쓰면 cloudflared 자기 자신을 가리키는 흔한 실수, 반드시 `http://<서비스명>:<포트>`로.

## 자동 배포 (`scripts/linux/auto_deploy.sh`)

**Mac에서 `git push origin main`만 하면 5분 안에 linuxserver에 반영된다** (trading 전용 변경은 제외). 방식: GitHub Actions 셀프호스트 러너가 아니라 **pull 방식 cron**(보안상 이유로 이렇게 결정됨, `DECISIONS.md` 참고).

- linuxserver crontab `*/5 * * * *`로 실행. `origin main` fetch → 로컬 SHA와 다르면 진행.
- `main` 브랜치가 아니거나 tracked 파일에 dirty 변경 있으면 **머지 안 하고 Slack 알림만** 내고 중단. `merge --ff-only`만(diverged면 중단, 강제 머지 없음).
- `trading/*`, `docker-compose.trading.yml`만 바뀐 커밋은 **배포 자체를 스킵**(`git diff --name-only`로 판단). 빌드 대상은 `-f docker-compose.yml -f docker-compose.crypto-data.yml`뿐, `docker-compose.trading.yml`은 절대 compose args에 안 들어감 — 실거래 모멘텀 로테이션 봇은 항상 SSH 수동 배포.
- 실패하면 `failed-sha`에 기록해서 같은 실패 반복 재시도 안 함. 로그: `~/logs/host/auto-deploy.log`(1MB 넘으면 롤오버).
- `~/.local/state/ochestration/deploy/PAUSE` 파일 만들면 자동배포 전체 스킵(비상정지, 지우면 재개).

배포 확인 커맨드(실측 패턴, 2026-12-02):
```bash
ssh -i ~/.ssh/id_ed25519_linuxserver noroot@noroot.tail436a47.ts.net \
  "tail -5 ~/logs/host/auto-deploy.log"   # 마지막 줄이 [...] DEPLOYED <old-sha>..<new-sha>
docker logs ochestration-api-1 --since 5m | grep -i 'ctf_sync\|exception\|error'
```

## Flyway 마이그레이션

`backend/src/main/resources/db/migration/V1`~`V22`(계속 증가). `baseline-on-migrate: true`, `baseline-version: "0"`(스키마가 원래 Hibernate `ddl-auto: update`로 커져있던 걸 나중에 Flyway로 전환한 흔적). 지금은 `ddl-auto: validate`만 — **스키마 변경은 전부 새 `V<N>__설명.sql` 파일로만** 한다, 엔티티만 바꾸고 마이그레이션을 빼먹으면 운영 DB는 안 바뀐 채로 남는다(실제로 2026-12-02에 이 실수로 CTF 카테고리 ENUM 추가를 빼먹어서 insert가 매번 실패한 적 있음 — `TROUBLESHOOTING.md`).

## 로그 위치 (서버)

- 앱 로그: `docker logs ochestration-api-1` (stdout/stderr, 파일로 영속화 안 돼 있음 — `docker logs`로만 조회)
- 배포 로그: `~/logs/host/auto-deploy.log`, 크론 자체 로그 `~/logs/host/auto-deploy-cron.log`
