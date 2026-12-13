#!/usr/bin/env bash
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ ! -e .env ]]; then
  if [[ -e /Users/user/CODE/Ochestration/.env ]]; then
    cp /Users/user/CODE/Ochestration/.env .env
  else
    printf '%s\n' 'Warning: .env not found in worktree or main checkout; continuing.' >&2
  fi
fi

cd frontend && npm install
