# Hosted SHIELD operations — 5 December 2026

Production origin: **https://shield-field-evidence.vercel.app**. This is the deployed synthetic product, not approval to collect real field evidence. Existing role/site/task checks remain authoritative after Google or email OTP authentication.

## Deployment

Vercel project `shield-field-evidence`, team `sarthak-tripathys-projects`, project ID `prj_ytgxBB0HdEcIS503EYpoq5pxaoYk`. Python 3.12 FastAPI in `api/index.py`, Vite static frontend, function region `bom1`. The exact origin and `/auth/callback` are saved in Supabase; no wildcard redirect was added. Unique deployment URLs retain Vercel protection; the production alias serves the public sign-in shell and authenticated API.

Deployment uploads use an explicit source allowlist. Never upload `.runtime`, environment files, data, backups, browser state, tests or local media. `.vercelignore` supplies a second exclusion layer. Server values are encrypted Vercel production environment variables, never frontend `VITE_` values. PostgreSQL uses `sslmode=verify-full` and the checked-in public CA. The production guard requires managed Auth/private Storage, secure cookies and exact origin matching; API documentation is disabled. HTTPS, CSP, HSTS, no-sniff and API no-store headers are configured.

The root `requirements.txt` mirrors the exact backend lock pins because the deployment parser did not accept the nested lock include. Keep both files synchronized when updating dependencies. The build runs the frontend type check/build and `scripts/build_sw.py`; the offline shell excludes API and auth responses.

## Hosted worker

Supabase Cron invokes the production worker every minute through pg_net. `supabase/worker-schedule.sql` is the reviewed operational schedule. The worker trigger key exists only in Vault, the encrypted runtime environment and an owner-only ignored recovery/configuration file. Queued requests contain a **90-second HMAC signature**, not that permanent key. Requests are constant-time checked and a PostgreSQL advisory lock fences overlapping invocations. Each invocation processes at most 12 durable jobs with a 35-second start budget, with expiry/exhaustion repair and bounded part cleanup before job processing; process termination leaves leases reclaimable. Object calls have bounded timeouts. The original 5 MiB photo limit is preserved with authenticated 3 MiB upload/download chunks.

The first scheduler installation used a static bearer; it was replaced by HMAC and the trigger key rotated. Managed pg_net queue/schema ACLs belong to `supabase_admin`: ordinary hosted `postgres` cannot revoke its grants. The attempted revocation migration is not an effective security control. Never rely on these queue ACLs to protect credentials. Vault read access remains denied to browser/runtime roles; the queue contains only expiring signatures. Do not expose `net` or `vault` through the Data API.

Inspect `cron.job_run_details` and `net._http_response` for scheduler/HTTP status without printing request authorization headers or decrypted Vault values. The end-to-end acceptance ran with the local worker stopped: the hosted scheduler processed the uploaded image and returned HTTP 200. The local hosted preview worker was subsequently restarted. After the final fix deployment, hosted requests returned HTTP 200 and 24 expired assets had persisted cleanup progress.

## Encrypted application backup and restore drill

`scripts/supabase_backup.py capture` takes a read-only repeatable-read snapshot of 16 application tables across all tenants, captures referenced immutable private objects and verifies recorded original SHA-256 values. It includes a checksum/schema manifest and encrypts the archive with GPG AES-256. Archive and recovery key are owner-only; plaintext scratch is removed on completion. The key must be retained separately from an off-machine copy of the archive. A key left only beside an archive is not a complete recovery arrangement.

`verify-local` decrypts and validates the manifest, rejects traversal/symlink/duplicate entries, requires all referenced evidence and restores into a **new disposable local database**. It applies the reviewed application migrations, restores relationships/counts and checks all 19 tables have enabled/forced RLS. It drops only that newly generated drill database and helper roles. It never overwrites hosted data or the archival source database. Older archives restore with their exact reviewed application migration prefix; apply later reviewed migrations before resuming the current application.

Required operator environment: `DATABASE_URL` with a host-readable CA path, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` for capture; an explicitly loopback `ADMIN_DATABASE_URL` for the local drill. Supply these privately, not as command-line credentials. Example arguments once the private environment is loaded:

```bash
python -m scripts.supabase_backup capture --archive /private/offsite-staging/snapshot.gpg --key-file /private/separate-key/recovery.key --signing-key <FULL_SIGNING_KEY_FINGERPRINT>
python -m scripts.supabase_backup verify-local --archive /private/offsite-staging/snapshot.gpg --key-file /private/separate-key/recovery.key --trusted-keyring /private/trusted-signers.gpg
```

The verified initial hosted snapshot contains **2,223 reports/cases, 3,508 case events and 915 objects**. Its archive is `.runtime/backups/hosted-20261205.gpg`; the later verified `.runtime/backups/hosted-20261205-public.gpg` snapshot includes 2,224 reports/cases, 3,510 events and 917 objects, including public HTTPS acceptance data. These are application recovery snapshots: **managed Auth passwords/sessions/provider configuration and Vault/runtime secrets are intentionally excluded**. Drill Auth rows are local stand-ins, not a restored Supabase identity service. Full managed-project/Auth recovery, a recurring off-machine backup destination, retention and a measured recovery objective remain operational launch gates. This drill does not establish PITR or a full-project restore.

The preserved pre-cutover source has 2,222 reports and 913 objects. Do not resume its writes as a rollback: hosted acceptance writes have diverged and must first be reconciled. No live database restore was attempted.

## Verification and remaining gates

Verified: public Google chooser/PKCE callback → existing reviewer/site workspace; session reload; migrated case/history/photo rendering; original-photo access; public readiness/static/offline-shell responses; real authenticated report creation; 4,726,306-byte PNG chunk upload → hosted scheduled worker → checksum-identical chunked original; reviewer transition and audit history. A temporary case-fetch connection error recovered after reload; the case page now offers an explicit retry and cancels stale navigation responses.

The final isolated backend/recovery suite passed **66 tests**, including upload-retry, cleanup progress/budget, pool validation and maintenance-order regressions. Browser Auth regression tests passed 15 tests. Provider browser regressions use mocks; the separately described Google and hosted media acceptance used the actual services. A fresh full changed-file CodeRabbit review completed with zero findings. The subsequent focused review returned four major and two minor findings/questions. Source-confirmed issues were fixed: final-chunk replay now compares linked original ranges before touching deleted parts; cleanup records completed rows, includes small chunked assets and enforces a remaining-time budget; maintenance runs before jobs; invalid one-connection scheduler pools fail at startup. These fixes have regression checks; no clean post-fix remote re-review is claimed. No test or review establishes absence of every vulnerability.

Still required before real pilot/production certification:

- Replace the Google/SMTP credentials disclosed in chat. The owner explicitly instructed retaining the old SMTP key; it was not deactivated.
- Verify a sender domain. Current free-mail sender delivery was tested, but domain authentication is not configured because no domain is owned.
- Resolve Supabase's Pro-only leaked-password-protection advisory or record an explicit risk decision; no paid upgrade was made.
- Complete managed Auth/project recovery and recurring off-machine encrypted backup retention with the owner.
- Invite and bind real team identities to approved sites/roles, rehearse the five-person workflow, complete named physical Android offline runs and assistive/outdoor/reviewed Odia checks.
- Record sponsor/event eligibility, retention/grievance ownership and required policy approvals. Deferred PRD features remain tracked in product-readiness/progress documents.


## Follow-up: login and private off-machine copy

A fresh explicit sign-out → Google account chooser → PKCE callback → authorized review queue passed after the owner reported saving the Google provider secret. Rotation itself remains **unconfirmed**: a fresh Google Cloud client inventory still showed only the original enabled secret created 4 December. Do not disable that entry until an additional credential is visible and its use has been verified. Provider secrets were not revealed or copied during this check.

With the owner’s explicit approval, the verified encrypted application archive was uploaded as a [private off-machine backup](https://drive.google.com/file/d/1xTThWYfaUCQNwb4ZrQtCMwNzd10DCOJx/view?usp=drivesdk). Readback confirms 7,832,480 bytes, MD5 `2448f7b2c3442c2680497e514d97fac7`, and only the owner user permission. The [non-secret verification report](https://drive.google.com/file/d/1Q_5MIksbg3osaygQZJ-06FAXp9ISc4nD/view?usp=drivesdk) was uploaded separately. The recovery key was **not uploaded**; retain a separate protected copy, such as an offline password-manager recovery record. Losing the laptop without a separate key copy would leave the encrypted Drive archive unrecoverable. This is a verified one-time off-machine snapshot, not a recurring backup schedule or a managed Auth/project restore.

The current health advisor has no findings; the security advisor retains the Pro-only leaked-password-protection warning and three informational notices for intentionally inaccessible legacy/session/migration tables. All 19 application tables retain forced RLS; owner roles remain reviewer/tenant_admin in the configured site. Two latest scheduled worker requests returned HTTP 200 and cleanup progress reached 52 expired assets. No paid upgrade, domain purchase, SMTP-key deactivation or pilot-policy approval was performed.


## Latest callback recovery check

A later live attempt completed the provider exchange but hit an application-session transport error. `getSession()` now retries that safe GET once on a transport error; HTTP 401/403 are not retried and the single-use Google code exchange is not replayed. All **16** Auth browser regression tests passed, including an interrupted session-read fixture and exactly one PKCE exchange. Deployment `dpl_GPyJEnBrBBbCx5euuiRs9p6kmgVU` passed public endpoint/header checks and a new live Google chooser → callback → authorized reviewer queue test. The frontend-scoped CodeRabbit review completed with two **major questions**, both refuted against the reviewed source: duplicate chunk replay is accepted and covered by the existing backend regression; `CaseDetail` is keyed by route path and remounts between cases. No additional source change was required for those hypotheses. Google credential rotation remains unconfirmed by the refreshed client inventory and no old credential was disabled.

## Role-access schema revision — 6 December 2026 (deployed)

The source adds `20261206110320_role_access.sql`: membership revisions and append-only `membership_changes`. Updated snapshots contain 17 application tables and verify 20 enabled/forced-RLS tables; pre-revision archives still restore using their original reviewed migration prefix (16 application / 19 RLS tables). The migration is applied and deployment `dpl_D117wA9UpVpTXHtRNsNpCKAraEuj` is promoted to production. Live authorization checks, temporary-identity cleanup and unchanged original-data counts are recorded in [hosted role verification](HOSTED_ROLE_ACCESS_VERIFICATION.md). See [role-access contract](ROLE_ACCESS.md).

## Local deployment checks — #6

Before building/deploying, run `python scripts/check_deployment.py --supabase-origin https://<project-ref>.supabase.co`. This checks exact SPA-root rewrites, equal deployment/backend dependency pins (ignoring comments/blank lines), and exact agreement between the static CSP connect source and the runtime origin. The Vercel build runs the same check using its server-side `SUPABASE_URL`; a preview pointing to another project fails closed instead of shipping broken sign-in.

For a different project, run the same command with `--write`, review/commit the generated `vercel.json`, then rerun the check without `--write`. Generation is an explicit source change before deployment; changing headers during the remote build is not relied on. No wildcard Supabase domain is allowed by this check. All CI verification for this work runs locally; no GitHub Actions workflow is added.

The remaining #6 owner gates are still open: confirmed Google credential rotation, replacement of the previously disclosed SMTP credential, a verified sender domain, and a recorded decision on leaked-password protection. This code change does not claim those provider operations occurred or deactivate any existing credential.

## Backup hardening and activation boundary — #48

Recovery keys must exist before capture. Create one deliberately with `python -m scripts.supabase_backup init-key --key-file /private/recovery.key`; a missing or mistyped key path during capture fails without creating a replacement. Retain a protected key copy separate from the archive destination.

New capture requires `--signing-key <full GPG fingerprint>` in addition to encryption. Configure that signing identity outside the repository, preferably on protected hardware/offline storage. Export only its public verification key into a trusted keyring. Restore with `--trusted-keyring /private/trusted-signers.gpg`; the detached manifest signature is checked before trusting the manifest's file hashes or extracting table data. An archive forged by someone possessing only the encryption passphrase fails signature verification. Older unsigned archives require an explicit `--allow-unsigned` recovery exception and a separately authenticated provenance record. Never use that exception for a newly produced archive.

Archives **contain personal data**, including actor identifiers, invitation email/error fields and evidence location/media. They exclude Auth credentials but are not anonymized. Use private encrypted storage, restrict operators, and handle archive copies under the same access/retention rules as the source data. Local Compose restore snapshots are plaintext owner-only scratch: directories 0700, files 0600, and owner-only umask. Remove them after the documented drill/recovery need ends.

`infra/systemd/shield-backup.{service,timer}` is a reviewable weekly local capture/restore template; it is **not installed or enabled by this change**. Adapt `/opt/shield` and the service user, provision an owner-only `/etc/shield/backup.env` with existing runtime variables plus `SHIELD_BACKUP_DIRECTORY`, `SHIELD_BACKUP_KEY_FILE` (outside that directory), `SHIELD_BACKUP_SIGNING_KEY` and `SHIELD_BACKUP_TRUSTED_KEYRING`. The signing key/agent must be available to that service identity. Run the service manually and inspect `journalctl -u shield-backup` before enabling the timer. Every successful cycle restores into a disposable loopback database and only then keeps the newest 12 job-named local archives. Configure and verify private off-machine copy/retention independently before treating this as disaster recovery.

The proposed local capture interval is weekly (a seven-day target, not a measured recovery guarantee). Off-machine RPO/RTO remain uncommitted until remote transfer, separate-key recovery, managed Auth recovery and a timed restore are verified. Failure of signing, capture or restore makes the local service fail; no successful-backup claim is emitted.

Compose API/database/worker services have memory/process limits; standalone workers publish a heartbeat only after successful queue cycles, and container healthchecks reject stale heartbeats. Evidence publishing now explicitly labels the acceptance mappings and prose as hand-written editorial claims gated by aggregate counts, rather than claims inferred automatically from every test ID.

Cron observability remains an owner gate: inspect `cron.job_run_details` and HTTP response status (never queued Authorization headers), investigate consecutive failures, and configure/verify managed retention and an alert destination. A checked-in local timer does not establish hosted cron alerting or a recurring off-machine archive.

## Committed MFA changes and sign-out cache coordination — #24

Factor verification/removal is a provider commit. Subsequent factor-list, assurance and app-session reads run independently; a failure offers a session-update retry without repeating the provider mutation. A failed assurance lookup remains unknown, and authenticator setup is offered only after a successful factor list confirms no verified factor.

After removal, failed refresh retains an explicit refresh-only recovery path even though the factor has disappeared. While recovery is pending, new factor mutations are disabled. The SDK's short refresh-failure cooldown can require waiting before a provider retry succeeds.

Completed sign-out waits for any in-flight account-security actor-cache write before deleting the actor. A sign-out that is merely in flight cannot delete the cached actor; failed logout preserves offline recovery metadata. Browser regressions hold an actual IndexedDB transaction while successful/failed logout races the MFA session update.

## MFA read protection and temporary credentials — #23

For MFA-enrolled managed identities, all private API routes now require AAL2 except session bootstrap/status and sign-out, so the account-security page can perform provider verification. Sensitive GET/HEAD requests no longer bypass MFA. Existing role/site/media checks still apply after verification.

Provider access/refresh credentials and the PKCE verifier use sessionStorage, retaining same-tab redirect/reload recovery while ending persistence when that tab session ends. The exact project's legacy localStorage credential/verifier/user entries are removed before creating the SDK client; unrelated local preferences remain. SessionStorage is still JavaScript-accessible within the active tab, so this reduces persistent/shared-device exposure without claiming XSS immunity. The existing HttpOnly cookie continues to back API requests while its access token remains valid.

Apply the reviewed `private_export_expiry_cleanup` migration before rolling out the sweeper. The API-triggered and standalone worker roles can delete expired exports within the current tenant; each sweep removes at most 100 snapshots and leaves unexpired/other-tenant snapshots intact. This change does not claim a retention policy for unrelated audit or sync history.

## Media upload recovery — #11

Chunk assembly reports missing parts as a retryable 422 client error. Identical concurrent final chunks select one checksum-matching object; temporary parts remain available to concurrent assemblers and are removed in bounded batches after terminal media states are at least 24 hours old. The upload SHA-256 records received bytes for retry comparison; worker format/claimed-checksum validation still controls ready/rejected state.

The scheduled sweeper deletes expired/rejected raw objects through tenant-scoped media rows, then clears the matching pointer only after Storage deletion succeeds. Failed deletes retain the pointer for retry. No remote bucket enumeration is used. Existing ready originals remain referenced. Completion retries with a fresh operation key return the asset's actual quarantined/ready/rejected state.


## Worker trigger replay guard — #2

Apply the reviewed `worker_trigger_replay_guard` migration before deploying its verifier. The existing timestamp/HMAC header stays compatible with `supabase/worker-schedule.sql`; no Vault rotation or cron change is required. A single atomic database watermark accepts only timestamps newer than the last accepted signature. The watermark commits before job execution, so exceptions and rollbacks cannot re-enable a signature. Replays and older out-of-order signatures return 401; the next minute's freshly signed timestamp can run normally. Overlap remains fenced by the existing advisory lock.

The watermark is not a secret. Browser and worker roles have no table privileges; only the API role may read/update it. The existing `net` ACL migration is best-effort under managed ownership, as documented above; replay safety does not depend on hiding queued signatures. Verify runtime roles cannot read Vault and never print queued Authorization headers. After disaster recovery resets scheduler state, rotate the worker trigger secret before re-enabling cron so pre-recovery signatures cannot cross the recovery boundary. Deployment and hosted replay acceptance remain pending until the production source revision is reconciled.

## Local and hosted configuration boundary — issue #43

`supabase/config.jsonc` is a **local development configuration**, not a hosted settings export. Do not run `supabase config push` against the linked SHIELD project using this file. Hosted releases apply reviewed database migrations and application code; they exclude this file's Auth, SMTP, provider, redirect and network settings. Edit hosted settings individually in Dashboard so local defaults cannot erase working Google/SMTP configuration.

The local file enables TOTP enrollment/verification and requires passwords of at least 12 characters with letters and digits. Its 30-emails/hour setting is for the local test mailbox. It does not configure a production mail provider.

For hosted Dashboard review, require:

| Setting | Required value / evidence |
| --- | --- |
| TOTP enrollment and verification | Both enabled; verify the account-security flow before rollout |
| Minimum password length / requirements | 12 / letters and digits, including any directly created managed accounts |
| Email delivery | Custom SMTP; the last recorded provider is Brevo on port 587 with sender name SHIELD (5 December verification above) |
| Email send limit | At least 30/hour with custom SMTP, adjusted to provider capacity; the built-in sender remains limited to 2/hour regardless of local config |
| OTP | Eight digits, 600-second expiry, 60-second resend interval, reviewed code-only template |
| Signup / redirects | Invited accounts only; exact public origin and callback |

These are required settings and historical delivery evidence, **not a fresh hosted settings attestation**. Never record SMTP passwords or provider secrets in this table.

Database IP restrictions remain a documented deployment constraint: this project uses Vercel serverless egress without a configured fixed outbound address. An allowlist based on a laptop IP would block production pooler connections. Keep verify-full TLS and restricted database logins; enable restrictions only after fixed egress and recovery/operator IPv4/IPv6 ranges are established and tested. This records the present limitation; it does not claim an IP allowlist is enabled. The local `0.0.0.0/0` and `::/0` entries do not configure hosted enforcement.

References: [Supabase SMTP and rate limits](https://supabase.com/docs/guides/auth/auth-smtp), [database network restrictions](https://supabase.com/docs/guides/platform/network-restrictions). Network restrictions cover Postgres/pooler connections, not Auth or Storage HTTPS APIs.
