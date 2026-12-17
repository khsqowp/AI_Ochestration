#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

log=${DEPLOY_LOG:-"$HOME/logs/host/finance-deploy.log"}
mkdir -p "$(dirname "$log")"
if [[ -f $log ]] && (( $(wc -c <"$log") > 1048576 )); then mv "$log" "$log.1"; fi
exec >>"$log" 2>&1

state_dir="$HOME/.local/state/ochestration_finance"
mkdir -p "$state_dir"
if [[ -e $state_dir/PAUSE ]]; then echo "PAUSED $(date -Is)"; exit 0; fi

if ! mkdir "$state_dir/lock" 2>/dev/null; then
  lock_mtime=$(stat -c %Y "$state_dir/lock" 2>/dev/null || stat -f %m "$state_dir/lock")
  if (( $(date +%s) - lock_mtime < 3600 )); then echo "LOCKED $(date -Is)"; exit 0; fi
  rmdir "$state_dir/lock" 2>/dev/null || { echo "LOCK RETAKE FAILED $(date -Is)"; exit 0; }
  mkdir "$state_dir/lock" || { echo "LOCK RETAKE FAILED $(date -Is)"; exit 0; }
fi
trap 'rmdir "$state_dir/lock" 2>/dev/null || true' EXIT

fail() { echo "FAILED $(date -Is): $*"; exit 1; }
branch=$(git branch --show-current) || fail "cannot read branch"
[[ $branch == finance ]] || fail "branch is $branch, expected finance"
[[ -z $(git status --porcelain --untracked-files=no) ]] || fail "tracked working tree is dirty"

timeout 60 git fetch --quiet origin finance || fail "git fetch failed"
old_sha=$(git rev-parse HEAD) || fail "cannot read HEAD"
remote_sha=$(git rev-parse origin/finance) || fail "cannot read origin/finance"
[[ $old_sha == "$remote_sha" ]] && { echo "CURRENT $(date -Is)"; exit 0; }
[[ ! -f $state_dir/failed-sha || $(cat "$state_dir/failed-sha") != "$remote_sha" ]] || { echo "SKIP FAILED SHA $remote_sha $(date -Is)"; exit 0; }

git merge --ff-only origin/finance || fail "fast-forward merge failed"
if ! timeout 1800 docker compose up -d --build; then
  printf '%s\n' "$remote_sha" >"$state_dir/failed-sha"
  fail "docker compose up failed"
fi
healthy=false
for ((attempt=1; attempt<=15; attempt++)); do
  if curl -fs http://localhost:5555/healthz >/dev/null; then healthy=true; break; fi
  (( attempt < 15 )) && sleep 2
done
if [[ $healthy != true ]]; then
  printf '%s\n' "$remote_sha" >"$state_dir/failed-sha"
  fail "health check failed"
fi
rm -f "$state_dir/failed-sha"
echo "DEPLOYED ${old_sha:0:7}..${remote_sha:0:7} $(date -Is)"
