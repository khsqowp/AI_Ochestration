#!/bin/bash
set -u

# Runs every minute via cron. The admin "즉시 배포" button writes a timestamp into
# this file (bind-mounted into the api container); picking it up here means a
# manual deploy lands within ~1 minute instead of waiting for auto_deploy.sh's own
# 5-minute poll. auto_deploy.sh already no-ops when there's nothing new to deploy
# and is lock-protected against overlapping with the regular cron run.

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
trigger_dir=${DEPLOY_TRIGGER_HOST_DIR:-$HOME/.local/state/ochestration/deploy-trigger}
trigger_file=$trigger_dir/requested

[ -f "$trigger_file" ] || exit 0
rm -f "$trigger_file"
exec /bin/bash "$script_dir/auto_deploy.sh"
