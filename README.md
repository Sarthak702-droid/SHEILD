# SHIELD

A working local synthetic demonstration: React/TypeScript PWA, FastAPI, real PostgreSQL/PostGIS, private local media and a separately operated PostgreSQL-backed worker. One responsive frontend serves field `/app/*` and reviewer `/console/*` workspaces.

Hosted product: https://shield-field-evidence.vercel.app · Local preview: http://127.0.0.1:4180 · Planning: http://127.0.0.1:4173/planning/

The interface now follows the supplied SHIELD brand/UX guidance with responsive field and reviewer workspaces, larger evidence text, keyboard navigation, due-grouped tasks, field-readiness checks and private reporter history. See [product readiness and review findings](docs/PRODUCT_READINESS.md) and [UI previews](docs/ui/) for the current implementation and remaining acceptance gates.

## Supabase integration

The public HTTPS deployment uses Supabase identity, private database/Storage and a bounded hosted scheduled worker. Google login, migrated evidence and a 4.7 MB photo upload → scheduled processing → original checksum were verified. This remains a synthetic demonstration: credential rotation, managed Auth disaster recovery, verified email domain, real team onboarding and physical pilot gates remain open. See [hosted operations and recovery](docs/HOSTED_OPERATIONS.md).

Supabase Auth, private Postgres and private Storage are now active at **http://127.0.0.1:4180**. Real Google sign-in and email OTP are verified. The migration preserved 2,222 reports/cases, 3,506 case events and 913 referenced objects with checksum verification, plus the explicitly configured owner memberships. The source API/worker remain stopped and the source database/media backup is preserved. The active API and worker use `infra/compose.supabase.yaml`; do not start the old local profile over this cutover. See [setup, verification and remaining production gates](docs/SUPABASE_SETUP.md). Existing role, site, task and ownership checks remain server-controlled; signing in does not grant a role.

Role and site access now has one server policy, capability-driven navigation, task-kind checks and audited administration for existing invited accounts. See [role/access contract and epic mapping](docs/ROLE_ACCESS.md). The hosted migration and production release are complete; see [live role verification, cleanup and integrity results](docs/HOSTED_ROLE_ACCESS_VERIFICATION.md).

## Run

Prerequisites: Docker/Compose, Python 3.12 and Node 24. From this workspace:

```bash
python3 scripts/init_env.py
set -a
source .runtime/env
set +a
docker compose -f infra/compose.yaml --profile app build api
docker compose -f infra/compose.yaml --profile app up -d --no-build --wait
python3 scripts/serve_planning.py
```

The migration job applies versioned migrations and seeds isolated invited accounts. Local credentials are generated into `.runtime/demo-accounts.json`, readable by the workspace owner. Use `reporter@shield.demo`, `reviewer@shield.demo`, `inspector@shield.demo`, and `contractor@shield.demo` with the generated password from that file. Additional accounts test wrong-site/tenant, unconfigured and admin-only boundaries. Do not publish these demo accounts. Runtime secrets, credentials, backups and media are excluded from source and from the planning HTTP server.

The current workspace is already running in Compose. `docker compose -f infra/compose.yaml --profile app stop` stops it without deleting data. The database uses a named volume; private media uses `.runtime/media`. Do not remove either while evidence must be retained. `scripts/run-local.sh` is the alternative host-process development mode; stop Compose API/worker before using the same port in that mode.

## Demonstrate the loop

1. Sign in as reporter, prepare for field, capture or skip photo, add location/landmark, and save offline. It is explicitly local-only. Reopen to inspect the receipt; reconnect and Sync now.
2. Reviewer opens the authorized queue/case, records review and assigns an inspector with due time. Queue pages and filters bind real server data.
3. Inspector saves a visit result, including offline intent if required, then syncs.
4. Reviewer creates a distinct approved mitigation task. Contractor submits evidence/result and a separate review request. An interrupted review-request retry does not resubmit the accepted result.
5. Independent reviewer checks proof/exception and closes or requests rework. Reopen preserves the earlier closure. Reporter refreshes the permitted disposition.

All sites and seeded fixtures are fictional. Source photos are optional. Reports guide inspection, not AQI, legal findings or health outcomes. Optional priority, links, map, AI and marketing remain off; exports, reviewed Odia, new identity invitations and configuration editing remain pilot work. Existing-account membership administration is documented in the role-access contract.

## Checks and evidence

```bash
set -a
source .runtime/env
set +a
.venv/bin/python -m pytest backend/tests -q
npm exec --prefix frontend playwright test -- --config frontend/playwright.config.ts
.venv/bin/python scripts/restore_check.py
python3 planning/tests/test_plan.py
```

For a new host, create `.venv` and install `backend/requirements.lock`; run `npm ci --prefix frontend` and `npm exec --prefix frontend playwright install chromium` for browser QA. The runtime image itself needs no Playwright browser. Authenticated browser specs require `.runtime/demo-accounts.json` (generated by `scripts/setup.py` or the Compose migration job); `admin-p1.spec.ts` and the `E07/E10/E17` owner-seeding scenario in `extensions.spec.ts` mutate `site_config_owners` and require a disposable loopback PostgreSQL database via `.venv/bin/python scripts/check_access.py --suite all` (or `--suite browser`, or `ADMIN_DATABASE_URL` pointing to a disposable loopback DB rather than `/shield`). Read `docs/M0_TEST_REPORT.md` for verification scope and manual release gates. The physical Android matrix, actual hackathon eligibility rules and five-member execution/rehearsal cannot be signed off by desktop automation.

API schemas: `/openapi.json`. Local plain HTTP is restricted to loopback; external hosting requires HTTPS and an explicit deployment/privacy/security review. This is not a production release.

Planning status is stored in `planning/implementation-progress.json`, with evidence per criterion. It refreshes every ten seconds after the updated planning page is loaded. Existing browser self-reported checks remain separate. Build the canonical planning data with `python3 planning/build_plan.py`; this does not erase implementation evidence.

E01/E02 implementation details, transaction/lock rules and acceptance procedure: [E01/E02 contract](docs/E01_E02_CONTRACT.md). Automated verification is complete in the declared desktop environment; five-member setup and named physical Android acceptance remain separate manual criteria.

E03 retry-safe sync, authentication pauses, retry/receipt invariants and restart verification: [E03 contract](docs/E03_CONTRACT.md).

Required M0 completion, acceptance coverage and manual gates: [step-by-step checklist](docs/M0_COMPLETION_CHECKLIST.md).
