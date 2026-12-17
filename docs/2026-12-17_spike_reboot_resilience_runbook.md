# 스파이크/재부팅 복원력 조치 런북 (2026-12-17)

## 배경

linuxserver(ochestration 스택)와 oracle_server(152.67.206.89) 두 호스트에 대해 "갑작스런
CPU/리소스 스파이크로 서버가 먹통되는 상황"과 "재부팅 후 정상 복구 안 되는 상황"에 대한 감사를
devops-troubleshooter 에이전트 2개로 각각 수행함(2026-12-17). 감사 결과 아래 5개 조치 항목이
확정됨. 각 항목은 전담 에이전트가 1개씩 순차로 처리하고, 처리 후 본 문서의 체크박스와 증거 필드를
직접 채운 뒤 다음 단계로 넘어간다. **순서를 건너뛰지 않는다** — 다음 단계 담당 에이전트는 시작 전
이 문서를 읽고 바로 앞 단계가 `[x]` 체크+ 증거 기입이 끝나 있는지 확인한 뒤에만 작업을 시작한다.

## 조치 순서 (저위험 → 서비스 재기동 필요 순)

### 1. [x] linuxserver: softdog 커널 모듈로 하드웨어 워치독 활성화

- 문제: `/etc/systemd/system.conf`에 `RuntimeWatchdogSec=30` 설정은 있으나 `/dev/watchdog` 디바이스가
  없어(softdog 모듈 미탑재) 완전 먹통 상황에서 자동 재부팅이 실제로는 작동 안 함.
- 조치: `ssh linuxserver`로 접속해 `softdog` 커널 모듈 로드 + `/etc/modules-load.d/`(또는 해당 배포판
  방식)에 영구 등록. `/dev/watchdog` 생성 확인. `systemctl status systemd-journald` 등 기존 서비스에
  영향 없는지 확인(모듈 로드는 재부팅 불필요, 즉시 적용).
- 영향: 서비스 재기동 없음. 저위험.
- 검증 커맨드: `lsmod | grep softdog`, `ls -la /dev/watchdog`, `systemctl show systemd.conf... (RuntimeWatchdogUSec)` 또는 `cat /sys/class/watchdog/watchdog0/*` 로 커널이 워치독을 실제로 열어 쓰고 있는지 확인.
- 증거: softdog 대신 **iTCO_wdt**(인텔 하드웨어 TCO 워치독, 이 보드에 실재) 사용으로 변경 —
  `/etc/modules-load.d/itco_wdt.conf`가 이미 존재했으나 미로드 상태였던 걸 사용자가 직접
  `sudo modprobe iTCO_wdt`로 로드. 결과: `lsmod`에 `iTCO_wdt`+`intel_pmc_bxt` 표시, `/dev/watchdog`·
  `/dev/watchdog0` 생성 확인(`crw------- root root`), `/sys/class/watchdog/watchdog0/identity`=
  `iTCO_wdt`, `timeout`=`30`(systemd `RuntimeWatchdogSec=30`과 일치). 영구 등록 파일은 이미 있었으므로
  재부팅 후에도 자동 로드됨(`/etc/modules-load.d/itco_wdt.conf` 내용 `iTCO_wdt` 확인). 소프트웨어
  에뮬레이션(softdog)이 아니라 실제 하드웨어 타이머라 더 신뢰도 높음. 컨테이너 13개 전부 영향 없이
  계속 `Up` 상태 확인(`docker compose ps`). systemd가 디바이스를 실제로 열어 쓰는지는 `systemctl show`가
  sudo 비밀번호 필요해 비대화형으로 확인 못 했음 — timeout 값 일치로 간접 확인, 완전한 systemd-side
  확인은 추후 필요시 보완.

### 2. [x] oracle_server: softdog 커널 모듈로 하드웨어 워치독 활성화

- 문제: 동일 — `/dev/watchdog` 없음, systemd 워치독도 비활성.
- 조치: 1번과 동일한 방식을 `ssh -i /Users/user/CODE/oracle_server/ssh-key-2026-10-24.key opc@152.67.206.89`
  로 적용. Oracle Linux 9 KVM 게스트이므로 `softdog` 모듈이 실제로 동작하는지(가상화 환경에서 일부
  watchdog 드라이버가 안 먹을 수 있음) 반드시 `/dev/watchdog` 생성 여부로 확인하고, 안 되면 이유를
  기록(OCI 자체 인스턴스 헬스체크로 대체 검토는 범위 밖, 기록만).
- 영향: 서비스 재기동 없음. 저위험.
- 검증 커맨드: 1번과 동일.
- 증거: 이 호스트는 `systemd-detect-virt`=`kvm`, `dmidecode`=`KVM Virtual Machine`인 OCI Ampere ARM
  (aarch64) 게스트. 1번과 달리 **실제/에뮬레이션 하드웨어 워치독 경로가 없었음** — `sbsa_gwdt`(ARM SBSA
  제네릭 워치독), `wdat_wdt`(ACPI WDAT), `i6300esb`(QEMU 에뮬레이션 PCI 워치독) 세 모듈 모두 `modprobe`는
  성공했지만 어느 것도 매칭되는 디바이스를 찾지 못해 `/dev/watchdog` 생성 안 됨(ACPI 테이블에 WDAT 없음,
  PCI에 i6300esb 없음, SBSA GWDT 디바이스 없음 — 이 OCI 하이퍼바이저 설정에 워치독 디바이스 자체가
  안 붙어있음). 세 모듈 전부 `modprobe -r`로 언로드 후 **softdog**로 폴백.
  `sudo modprobe softdog` → `/dev/watchdog`·`/dev/watchdog0` 생성 확인(`crw-------`), 초기
  identity=`Software Watchdog`, timeout=60. `/etc/modules-load.d/softdog.conf`에 `softdog` 추가(재부팅 후
  자동 로드). `/etc/systemd/system.conf`의 `#RuntimeWatchdogSec=off`를 `RuntimeWatchdogSec=30`으로
  변경(1번 linuxserver와 동일 값) 후 `sudo systemctl daemon-reexec`(PID 1만 재실행, 서비스 재시작 없음).
  적용 후 `systemctl show -p RuntimeWatchdogUSec`=`30s`, `/sys/class/watchdog/watchdog0/state`=`active`,
  `timeout`이 60→30으로 바뀜(systemd가 디바이스를 실제로 열어 쓰고 있다는 증거). `docker ps` 4개
  컨테이너(promtail/node-exporter/spiderfoot/hermes) 전부 작업 전후 `Up`, 재시작 없음 확인.
  **한계 — 반드시 인지할 것**: softdog는 소프트웨어 에뮬레이션이라 커널 타이머 기반 kick이 실패하는
  경우(커널 자체가 완전히 멎어 인터럽트/타이머가 안 도는 진짜 커널 데드락·패닉)에는 1번의 iTCO_wdt 같은
  독립 하드웨어 타이머만큼 구제가 안 됨 — systemd(PID 1)나 다른 유저스페이스 프로세스가 멎었는데 커널
  스케줄러 자체는 살아있는 상황(dockerd 행, 리소스 폭주로 유저스페이스 스톨 등)에서는 타이머가 계속
  돌아 타임아웃 시 패닉/리부트를 유발하므로 여전히 유효. 이 OCI 게스트는 구조적으로 진짜 하드웨어 워치독
  경로가 없어(하이퍼바이저가 안 열어줌) softdog가 현재 가능한 최선.

### 3. [x] linuxserver: earlyoom 설치

- 문제: 반응형 커널 OOM killer만 있음. 2026-12-14 21:19 global OOM(NetworkManager 스레드 강제 종료)
  이력 확인됨 — cgroup 격리가 100%가 아님을 보여주는 실제 사례.
- 조치: `apt install earlyoom`(또는 해당 배포판 패키지 매니저), 서비스 enable+start, 기본 설정으로
  충분한지 확인(필요시 `-m` 임계값 튜닝은 보수적 기본값 유지, 과도한 튜닝 금지).
- 영향: 백그라운드 서비스 1개 추가, 기존 컨테이너 재기동 없음. 저위험.
- 검증 커맨드: `systemctl is-active earlyoom`, `journalctl -u earlyoom --since today`.
- 증거: 사용자가 직접 `sudo apt install -y earlyoom` + `sudo systemctl enable --now earlyoom` 실행.
  확인: `systemctl is-active`=`active`, `is-enabled`=`enabled`, `dpkg -l`에 `earlyoom 1.7-2 amd64` 설치됨.
  컨테이너 13개 전부 영향 없이 `Up` 유지(`docker compose ps`).

### 4. [x] oracle_server: earlyoom 설치

- 문제: 동일 — 2코어/10G 박스에서 스왑 압박 → 느려지다 멈추는 패턴이 실제 위험.
- 조치: 3번과 동일 방식 적용(Oracle Linux 9이므로 `dnf install earlyoom`, EPEL 필요시 확인 후 설치).
- 영향: 저위험.
- 검증 커맨드: 3번과 동일.
- 증거: `sudo dnf install -y earlyoom` 바로 성공 — EPEL 없이도 이 box의 기본 레포에 패키지가 이미
  있었음(`earlyoom-1.7-2.el9.aarch64`, 42KB). EPEL 설치/확인 단계는 불필요해서 스킵.
  `sudo systemctl enable --now earlyoom` 후 확인: `is-active`=`active`, `is-enabled`=`enabled`.
  `journalctl -u earlyoom --since today`: 에러 없이 정상 기동, 기본 임계값으로
  `mem total: 10897 MiB, swap total: 5119 MiB` / SIGTERM mem≤3.67%·swap≤10%, SIGKILL mem≤1.84%·swap≤5%
  적용 확인(임계값 튜닝 안 함, 보수적 기본값 유지). `docker ps` 4개 컨테이너(promtail/node-exporter/
  spiderfoot/hermes) 전부 작업 전후 `Up`, 재시작 없음 확인.

### 5. [x] linuxserver: `@reboot` cron으로 배포 lock/PAUSE 잔재 정리

- 문제: `~/.local/state/ochestration/deploy/lock/`이나 `PAUSE` 파일이 비정상 종료 중 남아있을 경우,
  재부팅 후에도 auto_deploy.sh가 계속 막힐 수 있음(현재는 깨끗하지만 구조적 보장은 없음).
- 조치: `crontab -e`에 `@reboot` 한 줄 추가해 부팅 시 해당 lock 디렉터리만 정리(PAUSE 파일은 사용자가
  의도적으로 걸어둔 것일 수 있으니 **지우지 않음** — lock만 정리). 기존 cron 10개 항목에 영향 없게
  추가만 할 것.
- 영향: 재기동 없음. 저위험.
- 검증 커맨드: `crontab -l | grep @reboot`.
- 증거: `auto_deploy.sh`를 읽어 정확한 경로 확인(`state_dir=${DEPLOY_STATE_DIR:-$HOME/.local/state/ochestration/deploy}`,
  `lock_dir=$state_dir/lock`) → 실제 경로 `/home/noroot/.local/state/ochestration/deploy/lock`.
  `(crontab -l; echo "@reboot sleep 30 && rm -rf /home/noroot/.local/state/ochestration/deploy/lock") | crontab -`로
  추가. `crontab -l`로 검증: 기존 10개 항목 전부 그대로 있고 새 `@reboot` 줄 1개만 추가됨. `PAUSE` 파일은
  cron 줄에서 아예 언급 안 함(건드리지 않음). 적용 전 `ls -la .../deploy/`에 `lock/` 디렉터리 자체가 없음
  (현재 깨끗한 상태, `test -d ... → absent` 확인) — 재부팅 전까지는 실행 안 되므로 `rm -rf`는 미실행.
  `sleep 30` 유지: 이 lock 경로는 `/mnt/nas`(NFS)나 `/mnt/hdd2tb`가 아니라 `$HOME/.local/state` 즉 로컬
  루트 파티션(`/dev/disk/by-uuid/...`, `ext4`) 위에 있어 네트워크/외장 마운트 지연과 무관함 — 그래도 cron
  데몬·시스템 부팅 초기 타이밍에 대한 안전 여유로 30초 유지(줄일 근거는 있지만 줄여야 할 필요는 없어 보수적으로 유지).
  재부팅 테스트는 하지 않음(지시대로).

### 6. [x] linuxserver: docker-compose에 CPU 제한 + 모니터링 스택 메모리 제한 추가 (서비스 재기동 수반)

- 문제:
  (a) compose 전체에 `cpus:` 제한이 전혀 없어 n8n 워크플로 폭주나 MySQL 쿼리가 12코어를 다 먹을 수
      있음(사용자가 지목한 "스파이크" 시나리오의 핵심).
  (b) 모니터링 스택(`docker-compose.monitoring.yml`: prometheus/grafana/cadvisor/loki/promtail)에
      메모리 제한이 전혀 없어 무한 증식 시 #3에서 발견한 global OOM 패턴을 재유발할 수 있음.
- 조치: `/Users/user/CODE/Ochestration/docker-compose.yml`에 mysql/api/n8n 최소 3개 서비스에
  `cpus:`(또는 `deploy.resources.limits.cpus`, compose 버전에 맞는 문법 확인) 추가. 기존 `mem_limit`
  값과 균형 맞게 보수적으로 설정(전체 합이 호스트 코어 수를 과도하게 초과하지 않도록). 동시에
  `docker-compose.monitoring.yml`의 prometheus/grafana/cadvisor/loki에 `mem_limit` 추가.
  Mac에서 편집 → 기존 워크플로대로 git commit+push → linuxserver auto_deploy.sh가 5분 내 반영하거나,
  settings 페이지의 즉시 배포 트리거 사용. 배포 후 `docker compose ps`로 전 컨테이너 재기동 정상 확인.
- 영향: **mysql/api/n8n/모니터링 컨테이너 재기동 발생**(순단 가능). 이 단계만 서비스 영향 있음 — 그래서
  맨 마지막 순서.
- 검증 커맨드: `docker compose config` (문법 오류 없는지), 배포 후 `docker compose ps`, `docker stats --no-stream`.
- 증거: Mac `docker-compose.yml`에 `cpus:` 추가 — `mysql: 4`, `api: 4`, `n8n: 2`(기존 `mem_limit` 바로
  아래 줄, 다른 서비스는 변경 안 함). `docker-compose.monitoring.yml`에 `mem_limit:` 추가 —
  `prometheus: 1024m`, `grafana: 512m`, `cadvisor: 256m`, `loki: 512m`(`promtail`/`node-exporter`/
  `dashboard`는 범위 밖, 변경 안 함). 두 파일만 `git add` 후 커밋: `fix(compose): add cpu limits to
  mysql/api/n8n, mem limits to monitoring stack` (SHA `359e1195555ec9628e6f1abc983ce8fcd0c7fd00`),
  `git push origin main` 완료. 즉시배포 트리거(관리자 인증 필요)는 이 세션에 admin 세션 쿠키가 없어
  사용하지 않고 일반 5분 cron 대기로 처리 — linuxserver `git log -1`을 30초 간격으로 폴링, 9번째
  폴링(약 4분 30초~5분 경과)에서 커밋 반영 확인(`5afd76d..359e119` fast-forward).
  배포 후 검증: `docker compose -f docker-compose.yml config`에 `api`/`mysql`에 `cpus: 4`, `n8n`에
  `cpus: 2` 렌더링 확인. `docker compose -f docker-compose.monitoring.yml config`에 `cadvisor
  mem_limit: "268435456"`(256m), `grafana mem_limit: "536870912"`(512m), `loki mem_limit:
  "536870912"`(512m), `prometheus mem_limit: "1073741824"`(1024m) 렌더링 확인. `docker inspect` 결과:
  `ochestration-mysql-1` NanoCpus=4000000000 Memory=1342177280(1280m) Status=healthy,
  `ochestration-api-1` NanoCpus=4000000000 Memory=2684354560(2560m), `ochestration-n8n-1`
  NanoCpus=2000000000 Memory=1610612736(1536m) — 모두 기대값과 정확히 일치. 모니터링 4개 컨테이너
  `docker inspect` Memory도 설정값과 일치, `cadvisor`는 60초 후 `(healthy)`로 전환, `prometheus`/
  `grafana`/`loki`는 헬스체크 없이 `Up`. `docker compose ps`(main+monitoring 둘 다): 13개 컨테이너 전부
  `Up`/`healthy`, 재시작 루프나 unhealthy 없음. `ochestration-api-1` 로그: 정상 기동(Tomcat started,
  `Started OrchestrationApplication in 34.376 seconds`, 스케줄 작업 정상 실행). `ochestration-n8n-1`
  로그: 워크플로 3개 정상 activate, 에러 없음. `~/logs/host/auto-deploy.log` tail: mysql→api→web 순서로
  정상 recreate/start/healthy 시퀀스 확인, 실패 마커 없음. `~/logs/host/auto-deploy-cron.log` 마지막 줄
  `[2026-12-17T09:55:34+0900] DEPLOYED 5afd76d..359e119` — Slack 실패 알림 없음(알림은 실패시에만 발송,
  이번엔 조용히 성공). 예상 밖 이슈 없음 — mysql 포함 전 컨테이너 한 번에 깨끗하게 재기동됨.

## 완료 후

모든 항목 `[x]` 체크 + 증거 기입 끝나면, Ochestration 저장소에 이 문서 포함해 commit+push
(docker-compose 변경분도 같이). oracle_server 쪽 변경은 별도 git 저장소가 아니므로 커밋 대상 아님 —
이 문서에 증거로만 남긴다.

**2026-12-17 완료**: 1~6번 전부 `[x]` + 증거 기입 끝남. compose 변경(SHA `359e1195`)은 이미 별도
커밋으로 push·배포·검증 완료되어 있고, 이 문서 자체는 뒤이은 `docs:` 커밋으로 별도 push될 준비가 됨.
