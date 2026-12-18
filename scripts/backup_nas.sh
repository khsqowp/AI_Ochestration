#!/usr/bin/env bash
# Daily backup of the finance docker volume to the NAS (NFS at /mnt/nas, same mount as Ochestration nas_backup.sh).
# .env is deliberately NOT archived: the NAS share is world-writable NFS (sec=sys), so JWT_SECRET must not land there.
set -euo pipefail

VOLUME=${FINANCE_VOLUME:-ochestration_finance_finance_data}
IMAGE=${FINANCE_BACKUP_IMAGE:-alpine:latest} # already present locally; --pull=never below
NAS_MOUNT=${NAS_MOUNT:-/mnt/nas}
DEST=${FINANCE_BACKUP_DEST:-$NAS_MOUNT/Ochestration/site/finance}
LOG=${FINANCE_BACKUP_LOG:-$HOME/logs/host/finance-backup.log}
NOTIFY_SH=${NOTIFY_SH:-$HOME/CODE/Ochestration/scripts/linux/notify.sh}
KEEP_DAILY=14
KEEP_WEEKLY=8
state_dir="$HOME/.local/state/ochestration_finance"
pat='^finance-data-[0-9]{8}-[0-9]{6}\.tgz$'

mkdir -p "$(dirname "$LOG")" "$state_dir" "$HOME/.cache"
if [[ -f $LOG ]] && (( $(wc -c <"$LOG") > 1048576 )); then mv "$LOG" "$LOG.1"; fi
log() { printf '[%s] %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$*" | tee -a "$LOG"; }

stage=""
cleanup() { [[ -n $stage ]] && rm -rf "$stage"; rmdir "$state_dir/backup-lock" 2>/dev/null || true; }
fail() {
  log "FAILED: $*"
  if [[ -f $NOTIFY_SH ]]; then ( . "$NOTIFY_SH"; notify finance-backup 'Finance backup failed' "$*" ) || true; fi
  exit 1
}

if ! mkdir "$state_dir/backup-lock" 2>/dev/null; then
  lock_mtime=$(stat -c %Y "$state_dir/backup-lock" 2>/dev/null || echo 0)
  (( $(date +%s) - lock_mtime < 7200 )) && { log "LOCKED, skipping"; exit 0; }
  rmdir "$state_dir/backup-lock" && mkdir "$state_dir/backup-lock" || { log "LOCK RETAKE FAILED"; exit 0; }
fi
trap cleanup EXIT

# Same NAS guard as nas_backup.sh: NFS mounted + sentinel present.
timeout 10 ls "$NAS_MOUNT" >/dev/null 2>&1 || true
timeout -k 5 10 findmnt -t nfs,nfs4 "$NAS_MOUNT" >/dev/null 2>&1 || fail "NAS NFS mount missing"
timeout -k 5 10 test -f "$NAS_MOUNT/Ochestration/.nas-mounted" || fail "NAS sentinel missing"
timeout -k 5 30 mkdir -p "$DEST" || fail "cannot create $DEST"

stage=$(mktemp -d "$HOME/.cache/finance-backup.XXXXXX")
name="finance-data-$(date +%Y%m%d-%H%M%S).tgz"
uid=$(id -u); gid=$(id -g)

log "snapshot $VOLUME -> $name"
# Read-only mount; file list is taken first, tar fails loudly if a listed file vanishes.
timeout 600 docker run --rm --pull=never -v "$VOLUME":/data:ro -v "$stage":/out "$IMAGE" sh -ec '
  cd /data
  find . -mindepth 1 > /out/list
  tar czf /out/archive.tgz --no-recursion -T /out/list
  chown '"$uid:$gid"' /out/archive.tgz /out/list' || fail "docker snapshot failed"
mv "$stage/archive.tgz" "$stage/$name"; chmod 600 "$stage/$name"

[[ -s $stage/$name ]] || fail "archive empty"
tar tzf "$stage/$name" > "$stage/listing" || fail "archive not readable"
tar tzvf "$stage/$name" | grep -c '^-' > "$stage/nfiles" || true
grep -Eq '^\./[^/]+\.json$' "$stage/listing" || fail "archive lists no per-user state json"
live_n=$(grep -c . "$stage/list" || true)
arch_n=$(wc -l < "$stage/listing")
(( arch_n == live_n )) || fail "archive entries $arch_n != snapshot entries $live_n"
n_imports=$(grep -c '^\./imports/.*/original\.csv$' "$stage/listing" || true)
sum=$(sha256sum "$stage/$name" | cut -d' ' -f1)

timeout 600 cp "$stage/$name" "$DEST/$name.part" || fail "copy to NAS failed"
chmod 600 "$DEST/$name.part" 2>/dev/null || true
nas_sum=$(timeout 600 sha256sum "$DEST/$name.part" | cut -d' ' -f1)
if [[ $nas_sum != "$sum" ]]; then rm -f "$DEST/$name.part"; fail "sha256 mismatch on NAS copy"; fi
mv "$DEST/$name.part" "$DEST/$name"
printf '%s  %s\n' "$sum" "$name" > "$DEST/$name.sha256"
log "OK $name bytes=$(stat -c %s "$DEST/$name") sha256=$sum entries=$arch_n files=$(cat "$stage/nfiles") import_originals=$n_imports"

# Retention: only our own pattern, only after verified success. Newest 14, then newest per ISO week for 8 weeks.
mapfile -t all < <(ls -1 "$DEST" | grep -E "$pat" | sort -r)
declare -A seen_week=()
weeks=0
for i in "${!all[@]}"; do
  f=${all[$i]}
  (( i < KEEP_DAILY )) && continue
  d=${f#finance-data-}; d=${d:0:8}
  w=$(date -d "${d:0:4}-${d:4:2}-${d:6:2}" +%G-%V)
  if [[ -z ${seen_week[$w]:-} ]] && (( weeks < KEEP_WEEKLY )); then seen_week[$w]=1; weeks=$((weeks+1)); continue; fi
  rm -f "$DEST/$f" "$DEST/$f.sha256" && log "retention removed $f"
done
exit 0
