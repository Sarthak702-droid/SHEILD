# Owner issue rollout

Use local CI only. PRs 69–76 have merged; PR #83 adds audited location corrections and the pilot information-request gate. Review and test each remaining PR before merging. Deployment acceptance, rather than a source merge alone, determines which issues close.

The release package is built from an explicit tracked source allowlist outside the development checkout. Vercel's Node selection is 24.x, matching the locally installed build tooling. Build with `vercel build --prod`, stage with `vercel deploy --prebuilt --prod --skip-domain`, then verify and promote the same artifact. Do not upload `.runtime`, local credentials, backups, tests or browser state.

Tenant identity rollout has two phases:

Production uses individual Supabase `apply_migration` calls with the reviewed SQL of one named file at a time. Do not use `supabase db push` or another apply-all runner for phase 1: that would also install enforcement too early. `scripts/setup.py` applies every local migration and, only with `--seed-demo`, seeds synthetic accounts; it refuses non-loopback hosts and `AUTH_MODE=supabase`, and is for disposable local validation, never hosted rollout. The Vercel build does not apply migrations.

Phase 1 applies only these files, in order (replay protection and export-expiry cleanup must already be installed):

- `20261211090000_schema_hygiene.sql` (constraints and indexes from PR #77)
- `20261211114511_device_lifecycle.sql`
- `20261211114922_authorization_scope_lock.sql`
- `20261211115209_tenant_identity_scope.sql` (lookup preparation only)
- `20261211120400_configuration_governance.sql`
- `20261211121035_worker_pool_and_priority.sql`
- `20261211121644_committed_report_sync.sql`
- `20261211131334_audited_location_corrections.sql` (append-only correction records and effective-location view)
- `20261211150000_information_requests.sql` (reviewer questions and reporter replies, PR #79; the new runtime reads this table on report and case views)

Explicitly withhold `20261211123723_tenant_identity_enforcement.sql`. Keep the existing SELECT policies during phase 1. Stage and verify the new runtime against that prepared schema, then promote the tested artifact.

Phase 2 applies only `20261211123723_tenant_identity_enforcement.sql` after promotion. Verify managed sessions, invitation preview-bound acceptance and tenant isolation again. After enforcement, rollback requires a runtime that uses the narrow lookups; do not promote a legacy runtime blindly.

The deferred sync trigger assigns sequence numbers at commit, after domain work has finished. This avoids media-row/counter lock cycles and ensures a later-allocated ID that commits first cannot cause a delayed transaction to be skipped.

External evidence remains required for sponsor/pilot policies, consented model imagery, fluent Odia sign-off, physical Android/offline testing and team rehearsal. Dedicated devices remain the default; visual-cue inference remains unavailable without evaluation. No code change or test fixture constitutes those approvals.

Security-definer functions schema-qualify their relations and place `pg_temp` last, following [PostgreSQL safe function guidance](https://www.postgresql.org/docs/17/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY). Tests create harmless temporary masks and verify that only the intended application relations change.

New reporter information requests require `SHIELD_PILOT_INFORMATION_APPROVED=1` outside the explicitly local synthetic demo. Leave it unset until sponsor, staffing, consent, retention and grievance approvals are recorded. The case UI hides new requests while disabled; existing requests remain answerable. This release does not provide those approvals.
