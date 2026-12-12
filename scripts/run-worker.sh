#!/usr/bin/env bash
# Local worker launcher: load private settings; never execute the env file.
set -euo pipefail
shield_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$shield_root"
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != '--restart' ) ]]; then
  echo 'Usage: bash scripts/run-worker.sh [--restart]' >&2
  exit 2
fi
if [[ -f .runtime/sensor-worker.pid ]]; then
  read -r shield_previous < .runtime/sensor-worker.pid
  if [[ "$shield_previous" =~ ^[0-9]+$ ]] && kill -0 "$shield_previous" 2>/dev/null; then
    shield_command="$(tr '\0' ' ' < "/proc/$shield_previous/cmdline" 2>/dev/null || true)"
    if [[ "$shield_command" == *' -m backend.app.worker'* ]]; then
      if [[ "${1:-}" != '--restart' ]]; then
        echo 'Worker already running. Use: bash scripts/run-worker.sh --restart' >&2
        exit 1
      fi
      kill "$shield_previous"
    else
      echo 'Saved PID belongs to another process; refusing to stop it.' >&2
      exit 1
    fi
  fi
fi
set -a
source .runtime/env
if [[ -f .runtime/telegram.env ]]; then source .runtime/telegram.env; fi
set +a
export DATABASE_URL="${WORKER_DATABASE_URL:?Set WORKER_DATABASE_URL in .runtime/env}"
printf '%s\n' "$$" > .runtime/sensor-worker.pid
if [[ -n "${SHIELD_TELEGRAM_BOT_TOKEN:-}" && -n "${SHIELD_TELEGRAM_CHAT_ID:-}" ]]; then
  echo 'Starting worker with Telegram configured. Keep this terminal open.'
else
  echo 'Starting worker; Telegram destination is not configured yet.'
fi
exec .venv/bin/python -m backend.app.worker
