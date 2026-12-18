#!/usr/bin/env bash
# cron(5분)으로 도는 pull 방식 배포. origin/finance가 앞서 있으면 fast-forward -> 이미지 빌드 -> (필요 시 볼륨 소유자 이관) -> 기동 -> 헬스체크.
# 빌드/기동/헬스 중 하나라도 실패하면 이전 커밋·이전 이미지로 되돌리고 failed-sha를 남긴다(같은 커밋을 반복 시도하지 않음).
#
# 전체를 함수로 감싼 이유: 이 스크립트 자신이 `git merge`로 디스크에서 바뀔 수 있다. bash는 스크립트를 읽어가며
# 실행하므로, 함수 정의 전체를 먼저 파싱해 두면 실행 중 파일이 교체돼도 영향이 없다.
#
# 테스트용 환경변수: DEPLOY_LOG, DEPLOY_STATE_DIR, HEALTH_URL, DEPLOY_SLEEP, DATA_VOLUME, CHOWN_IMAGE, IMAGE_REPO.
set -euo pipefail

main() {
  cd "$(dirname "${BASH_SOURCE[0]}")/.."

  local log=${DEPLOY_LOG:-"$HOME/logs/host/finance-deploy.log"}
  mkdir -p "$(dirname "$log")"
  if [[ -f $log ]] && (( $(wc -c <"$log") > 1048576 )); then mv "$log" "$log.1"; fi
  exec >>"$log" 2>&1

  local state_dir=${DEPLOY_STATE_DIR:-"$HOME/.local/state/ochestration_finance"}
  mkdir -p "$state_dir"
  if [[ -e $state_dir/PAUSE ]]; then echo "PAUSED $(stamp)"; exit 0; fi

  # flock: 프로세스가 죽으면 커널이 락을 풀어 준다(오래된 락 파일/강제 탈취/남의 락 삭제 문제가 없다).
  # 락 파일은 지우지 않는다(지우면 서로 다른 inode를 잠그는 경쟁이 생긴다).
  exec 9>"$state_dir/deploy.lock"
  flock -n 9 || { echo "LOCKED $(stamp)"; exit 0; }

  local compose=(docker compose -p "${COMPOSE_PROJECT:-ochestration_finance}")
  local image_repo=${IMAGE_REPO:-ochestration_finance-finance}
  local health_url=${HEALTH_URL:-http://127.0.0.1:5555/healthz}
  local nap=${DEPLOY_SLEEP:-2}

  fail() { echo "FAILED $(stamp): $*"; exit 1; }

  local branch
  branch=$(git branch --show-current) || fail "cannot read branch"
  [[ $branch == finance ]] || fail "branch is $branch, expected finance"
  [[ -z $(git status --porcelain --untracked-files=no) ]] || fail "tracked working tree is dirty"

  timeout 60 git fetch --quiet origin finance || fail "git fetch failed"
  local old_sha remote_sha
  old_sha=$(git rev-parse HEAD) || fail "cannot read HEAD"
  remote_sha=$(git rev-parse origin/finance) || fail "cannot read origin/finance"
  [[ $old_sha == "$remote_sha" ]] && { echo "CURRENT $(stamp)"; exit 0; }
  if [[ -f $state_dir/failed-sha && $(cat "$state_dir/failed-sha") == "$remote_sha" ]]; then echo "SKIP FAILED SHA $remote_sha $(stamp)"; exit 0; fi

  local prev_tag=${old_sha:0:12} new_tag=${remote_sha:0:12} have_prev=false
  # 롤백용: 지금 돌고 있는 이미지에 이전 커밋 태그를 붙여 둔다(이미 있으면 그대로).
  local container running_id
  container=$("${compose[@]}" ps -q finance 2>/dev/null || true)
  if [[ -n $container ]]; then
    running_id=$(docker inspect -f '{{.Image}}' "$container" 2>/dev/null || true)
    if docker image inspect "$image_repo:$prev_tag" >/dev/null 2>&1; then have_prev=true
    elif [[ -n $running_id ]] && docker tag "$running_id" "$image_repo:$prev_tag"; then have_prev=true; fi
  fi

  git merge --ff-only origin/finance || fail "fast-forward merge failed"

  mark_failed() { printf '%s\n' "$remote_sha" >"$state_dir/failed-sha"; }
  wait_healthy() {
    local attempt
    for ((attempt = 1; attempt <= 15; attempt++)); do
      if curl -fs --max-time 5 "$health_url" >/dev/null; then return 0; fi
      (( attempt < 15 )) && sleep "$nap"
    done
    return 1
  }
  # 브랜치 포인터는 그대로 finance 위에 둔 채 이전 커밋으로 되돌린다. 위에서 트리가 깨끗함을 확인했고
  # `reset --keep`은 로컬 변경이 있으면 거부하므로(= --hard처럼 작업을 날리지 않음) 안전하다. 분리된 HEAD를 만들지 않는다.
  rollback() {
    echo "ROLLBACK to ${prev_tag} $(stamp): $1"
    mark_failed
    git reset --keep "$old_sha" || echo "GIT ROLLBACK FAILED: resolve manually (HEAD may be ahead of the running service)"
    if [[ $have_prev != true ]]; then echo "NO PREVIOUS IMAGE: service left as is"; exit 1; fi
    docker tag "$image_repo:$prev_tag" "$image_repo:latest" || true
    if IMAGE_TAG=$prev_tag "${compose[@]}" up -d --no-build && wait_healthy; then echo "ROLLED BACK to ${prev_tag} $(stamp)"
    else echo "ROLLBACK FAILED: previous version is not healthy either $(stamp)"; fi
    exit 1
  }

  export IMAGE_TAG=$new_tag
  # 빌드가 실패하면 실행 중인 컨테이너는 아직 건드리지 않았으므로 재시작 없이 코드만 되돌린다.
  if ! timeout 1800 "${compose[@]}" build; then
    mark_failed
    git reset --keep "$old_sha" || echo "GIT ROLLBACK FAILED: resolve manually"
    fail "docker compose build failed (running service untouched, code rolled back)"
  fi
  migrate_volume_owner "${compose[@]}" || rollback "volume owner migration failed"
  timeout 600 "${compose[@]}" up -d --no-build || rollback "docker compose up failed"
  wait_healthy || rollback "health check failed"

  docker tag "$image_repo:$new_tag" "$image_repo:latest" || true
  prune_old_images "$image_repo" "$new_tag" "$prev_tag"
  rm -f "$state_dir/failed-sha"
  echo "DEPLOYED ${old_sha:0:7}..${remote_sha:0:7} $(stamp)"
}

stamp() { date '+%Y-%m-%dT%H:%M:%S%z'; }

# 컨테이너는 비root(uid 1000)로 돈다. 예전(root) 볼륨은 새 컨테이너가 못 쓰므로, "소유자가 다른 파일이 하나라도
# 있을 때만" 새 컨테이너를 띄우기 전에 한 번 chown 한다(멱등). 이전 컨테이너를 먼저 멈춰 이관 중 root가 새 파일을 만들지 못하게 한다.
migrate_volume_owner() {
  local volume=${DATA_VOLUME:-ochestration_finance_finance_data} img=${CHOWN_IMAGE:-alpine:latest} stray
  docker volume inspect "$volume" >/dev/null 2>&1 || return 0 # 첫 배포: 이미지의 /app/data(node 소유)가 새 볼륨에 복사된다
  stray=$(docker run --rm --pull=never -v "$volume":/data "$img" find /data ! -user 1000 -print -quit) || return 1
  [[ -z $stray ]] && return 0
  echo "MIGRATE volume owner: $volume has files not owned by uid 1000 (e.g. ${stray}); stopping service and chowning $(stamp)"
  "$@" stop finance || return 1
  docker run --rm --pull=never -v "$volume":/data "$img" chown -R 1000:1000 /data || return 1
  stray=$(docker run --rm --pull=never -v "$volume":/data "$img" find /data ! -user 1000 -print -quit) || return 1
  [[ -z $stray ]] || { echo "MIGRATE incomplete: still not owned: $stray"; return 1; }
  echo "MIGRATE done $(stamp)"
}

# 최근 5개의 sha 태그 이미지만 남긴다(새 것·직전 것은 항상 보존). 사용 중인 이미지는 rmi가 거부한다.
prune_old_images() {
  local repo=$1 keep_a=$2 keep_b=$3 tag tags
  tags=$(docker image ls "$repo" --format '{{.Tag}}' | grep -E '^[0-9a-f]{12}$' | tail -n +6 || true)
  for tag in $tags; do
    [[ $tag == "$keep_a" || $tag == "$keep_b" ]] && continue
    docker rmi "$repo:$tag" >/dev/null 2>&1 || true
  done
}

main "$@"
exit $?
