#!/usr/bin/env bash
set -euo pipefail
shield_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$shield_root"
# Creates .runtime/env, or adds a distinct worker DB password to an older file (applied by setup.py below).
python3 scripts/init_env.py
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
  .venv/bin/pip install -r backend/requirements-dev.lock
fi
# npm lifecycle scripts of every installed package run here: build BEFORE loading private settings, and
# strip any of them already exported by the caller's shell (DB passwords, MEDIA_SIGNING_KEY, ...).
npm_without_secrets() {
  local -a unset_args=()
  local name _value
  # '|| [[ -n $name ]]' keeps a final assignment that has no trailing newline.
  while IFS='=' read -r name _value || [[ -n "$name" ]]; do
    [[ "$name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && unset_args+=(-u "$name")
  done < .runtime/env
  env "${unset_args[@]}" npm "$@"
}
npm_without_secrets --prefix frontend ci
npm_without_secrets --prefix frontend run build
set -a
source .runtime/env
if [[ -f .runtime/local-google.env ]]; then source .runtime/local-google.env; fi
if [[ -f .runtime/telegram.env ]]; then source .runtime/telegram.env; fi
set +a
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
.venv/bin/python scripts/setup.py --seed-demo
.venv/bin/python scripts/build_sw.py
DATABASE_URL="$WORKER_DATABASE_URL" .venv/bin/python -m backend.app.worker &
shield_worker_pid=$!
trap 'kill "$shield_worker_pid" 2>/dev/null || true' EXIT
.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 4180 --no-access-log --no-proxy-headers
