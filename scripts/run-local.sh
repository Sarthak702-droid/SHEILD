#!/usr/bin/env bash
set -euo pipefail
shield_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$shield_root"
if [[ ! -f .runtime/env ]]; then
  python3 scripts/init_env.py
fi
set -a
source .runtime/env
set +a
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
  .venv/bin/pip install -r backend/requirements-dev.lock
fi
container_cli="${SHIELD_CONTAINER_CLI:-}"
if [[ -z "$container_cli" ]]; then
  if command -v podman >/dev/null 2>&1; then
    container_cli="podman"
  else
    container_cli="docker"
  fi
fi
if [[ "$container_cli" == "podman" ]] && command -v systemctl >/dev/null 2>&1; then
  systemctl --user start podman.socket 2>/dev/null || true
fi
if ! "$container_cli" compose version >/dev/null 2>&1; then
  echo "Error: $container_cli compose is not available. Install or configure a Compose provider." >&2
  exit 1
fi
"$container_cli" compose -f infra/compose.yaml up -d postgres
for _ in $(seq 1 60); do
  if "$container_cli" compose -f infra/compose.yaml exec -T postgres pg_isready -U shield_owner -d shield >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
if ! "$container_cli" compose -f infra/compose.yaml exec -T postgres pg_isready -U shield_owner -d shield >/dev/null; then
  echo "Error: PostgreSQL did not become ready. Check logs with: $container_cli compose -f infra/compose.yaml logs postgres" >&2
  exit 1
fi
.venv/bin/python scripts/setup.py
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python scripts/build_sw.py
DATABASE_URL="$WORKER_DATABASE_URL" .venv/bin/python -m backend.app.worker &
shield_worker_pid=$!
trap 'kill "$shield_worker_pid" 2>/dev/null || true' EXIT
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 4180 --no-access-log
