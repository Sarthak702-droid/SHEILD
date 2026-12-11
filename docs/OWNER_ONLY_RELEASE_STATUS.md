# Owner-only remediation and local release checks — 11 December 2026

This record separates code fixes, local verification and remaining owner acceptance. It does not certify a release from aggregate test counts. Only issue #9 has been verified closed in this work.

## Repository and production reconciliation (#16)

GitHub main includes the reviewed nullable-identity fix (PR #54) and browser-header fix (PR #55). Production inspection resolved the public alias to deployment `dpl_CJXNmarv77ihTXZe1JcBhmzwr3KZ`, READY. Its earlier 11 December acceptance and source provenance are recorded in [the hosted report](HOSTED_REMAINING_EPICS_VERIFICATION.md). That release was based on local commit `50e675a` plus explicitly reviewed working-tree changes; it was not a clean build from current GitHub main. Preserve those newer production features when preparing the next deployment. The user's original worktree remains untouched by these isolated issue branches.

The hosted report's 100-backend/62-browser results are historical results for that release. They are not the results of the new issue branches below. Its public/header/identity/migration observations do not prove subsequent fixes have been deployed.

## Current local verification

No GitHub Actions workflow was added or invoked. CI/CD verification for this work uses disposable loopback PostgreSQL/PostGIS databases, local builds, local Chromium and local deployment configuration checks.

| Issue | Prepared scope | Local evidence | Completion boundary |
| --- | --- | --- | --- |
| #2 | Persistent monotonic HMAC replay guard | 112 backend tests; sequential, concurrent and failed-worker replay denial | CodeRabbit, migration-before-code rollout and hosted denial check |
| #6 | Exact SPA roots; CSP/runtime-origin and dependency-pin checks | Seven focused tests and direct deployment check | Credential rotation, sender domain and leaked-password-protection decision still unverified |
| #11 | Media reservation/finalization retries and terminal object cleanup | 116 backend tests, including concurrent identical final chunks and remote cleanup isolation/retry | CodeRabbit and hosted storage acceptance |
| #23 | AAL2 private reads, tab-scoped credentials and bounded export expiry | 111 backend tests; successful TypeScript/Vite build; Auth/PKCE/storage browser cases | CodeRabbit, expiry migration and hosted acceptance |
| #24 | MFA post-commit recovery and sign-out cache coordination | Focused Auth/MFA browser validation recorded on its PR | CodeRabbit and hosted MFA recovery acceptance |
| #38 | Static/API headers | Merged PR #55; local header assertions | Production Permissions-Policy rollout remains open |
| #43 | Hardened local-only Supabase configuration | JSONC parsed and password/TOTP/email settings asserted | Draft PR #56 waits for CodeRabbit; hosted dashboard settings are not freshly attested |
| #48 | Explicit keys, signed manifests, private scratch, local backup template and worker monitoring | 112 backend tests; real synthetic GPG verification/tamper rejection; Compose config validation | Signing/trust provisioning, activation, off-machine retention, timed recovery and cron alerting remain open |

The broad browser run for #23 passed 53 scenarios and exposed two failures: a missing isolated-worktree virtualenv link and an early media-reservation assertion. The interpreter link was restored; the configuration/storage checks passed in a focused rerun. A separate #24 broad run exposed a timing-dependent configuration-refresh expectation; the Auth/MFA scope was tested separately. The release-check PR now waits for completed field preparation and media reservation, and accepts the correct authentication alert role. Both previously failing scenarios passed together after these test-only corrections. Parallel fresh local runners also exposed a shared synthetic-password-file initialization race; the local access runner now serializes seeding while keeping databases/media isolated. These earlier runs are not relabeled all-pass.

## Physical and operational acceptance still required

- Run the complete loop twice on a named physical Android device, including restart/offline/interrupted media/expired session/storage pressure and account boundaries. Use [the runbook](acceptance/ANDROID_OFFLINE_TEST_RUNBOOK.md) and [record template](acceptance/ANDROID_TEST_RECORD_TEMPLATE.md).
- Record the five-person setup/owned-path rehearsal.
- Record manual keyboard, screen-reader, 200% zoom and outdoor readability checks; desktop browser emulation does not replace these.
- Confirm actual event/prebuild/AI eligibility and sponsor conditions.
- Verify recurring private off-machine backups, separate-key recovery and managed Auth/project recovery; a service template is not an enabled backup schedule.
- Reconcile the newer deployed source into a reviewed release revision before any production promotion. Run local CI against that exact revision and verify hosted migrations, role boundaries and media/MFA flows afterward.

These gates remain unchecked in [the manual checklist](acceptance/MANUAL_GATE_CHECKLIST.md). Keep #16 open until the required evidence exists. Do not close an issue merely because its draft code PR exists or because one automated subset passes.
