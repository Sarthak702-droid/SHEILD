# Hosted remaining-epic verification — 11 December 2026

Live application: https://shield-field-evidence.vercel.app

Final production deployment: `dpl_CJXNmarv77ihTXZe1JcBhmzwr3KZ` — READY, Python 3.12, region bom1. It was health-checked before promotion. Source was uploaded from an allowlist of 88 application files; runtime credentials, backups, tests and documents were excluded. The current source matches the staged final release by SHA-256. The base Git commit is `50e675a`; the release includes the reviewed working-tree changes, rather than claiming a clean commit build.

## Implementation and scope

The five source documents and all 17 canonical epics were reconciled in [the epic audit](REMAINING_EPIC_AUDIT.md). Shipped additions include private exports with separate grants, reasoned related-observation links, versioned explainable priority and bounded ranking, an attributed private map with uncertainty/vector fallback, explicit unavailable visual-cue state, hosted TOTP account security, geofence/sensitive-place administration and the current public explanation page. Existing sites keep optional review flags off until an authorized owner publishes them. Public intake remains authenticated and invited-only.

The final pass also preserved canonical pre-revision offline choices after configuration removal and fixed a real 360px overflow caused by long sensitive-place provenance. Vercel's tile-host CSP now agrees with the application's image-host allowlist. No actual model output or reviewed Odia is invented.

## Hosted database changes

- `20261211051546_remaining_product`: audited export grants/snapshots, direct case links and priority history; private schema grants and forced RLS.
- `20261211051557_geofencing`: site boundary/source/buffer, sensitive-place registry and reported/visited location context.
- `20261211053342_review_extension_indexes`: five covering foreign-key indexes identified by the hosted advisor.

All **30 application tables enable and force RLS**. Browser `anon` and `authenticated` roles have no schema usage. Evidence Storage remains private. Performance recheck cleared the five missing-FK-index notices; only informational unused indexes remain. Security advisories retain the previous three intentionally deny-all legacy-table notices and the pre-existing leaked-password-protection warning. See [Supabase remediation](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection); no paid setting or credential policy was silently changed.

## Automated verification

**100 backend tests and 62 Chromium browser scenarios passed**, with zero failed/skipped/flaky scenarios in the final browser run. The TypeScript/Vite build and canonical planning validation passed. The browser suite includes a long sensitive-place/source fixture reproducing the discovered mobile issue, plus geofencing, exports, grant revocation, map fallback, default-off tools, account security, landing keyboard/reduced-motion/axe checks and the original offline four-role loop.

Backend checks cover managed identity/AAL validation, database permissions, versioned configuration/commands, export privacy/repeatable snapshots, late-commit priority-page drift, scoped geofencing, worker fencing and recovery compatibility. Local test databases/media were disposable. Live/source databases were not used as disposable test targets.

## Live end-to-end evidence

**15 base API check groups and nine role workspaces passed**, using real managed sessions for reporter, second reporter, inspector, contractor, reviewer, tenant administrator, unconfigured account, wrong-site account and other-tenant reviewer. The real hosted response loop completed source receipt → inspection → mitigation evidence upload/worker processing → closure request → independent closure decision → private reporter outcome. Self-approval, forged role/site, task-kind downgrade and cross-tenant access were denied. Private original bytes matched their checksum.

**23 extension check groups passed**:

- owner-published optional tools in isolated site; original sites unchanged.
- live geofence registry writes authorized; reporter write denied.
- GPS observation evaluated against live PostGIS boundary.
- direct 250m related link preserves originals, excludes A-C chain and wrong role.
- unknown priority inputs remain an interval and need review.
- versioned priority provenance and reasoned override retain source score.
- live priority queue respects override band.
- private map returns bounded fuzzed observations and location uncertainty.
- missing visual model returns unavailable without invented output.
- reviewer cannot export without separate grant.
- real hosted TOTP enrollment and UI verification produce stronger authentication.
- real enrolled AAL1 cannot write; verified AAL2 can submit same intent.
- live authenticator removal refreshes session and clears factor UI.
- live admin UI grants separate export privilege.
- live UI downloads actual escaped CSV; private identity fields excluded.
- live printable snapshot rechecks permission before printing.
- live map UI and vector fallback keep linked observations available.
- live related and priority panels render on mobile; visual state honest.
- live export revocation blocks the existing session.
- live canonical pre-revision draft survives removed choice; modern choice resolves current revision.
- unversioned forged category remains rejected.
- optional tools switch off server-side while core review queue remains usable.
- final deployed API retains independently closed report and private reporter outcome.

**10 public/release checks passed**, covering root/about/help/privacy/sign-in, deep account/export/map URLs, response headers, truthful readiness and actual desktop/mobile landing-to-sign-in navigation.

The base API loop ran on the first production release `dpl_3YGG8w6xPzHQMNFBLDLWDgibXBj2`. The final release retained the same backend and added the verified mobile-layout correction; exports, print reauthorization, map/case panels, revocation, configuration compatibility and the final closed outcome were checked on the final deployment. Final error-log scan returned zero entries.

Browser verification was completed across bounded reruns. Native Chromium produced local `ERR_NETWORK_CHANGED` failures, and one initial HTTP-forwarding client also timed out. Final online browser checks forwarded actual live HTTPS responses through Node and cached immutable release assets; API/provider responses were not mocked. Initial verifier assumptions about collapsed mobile navigation and sequencing independent test phases were corrected. One failed live mobile assertion was a product issue and was fixed and reverified; failures were not relabeled as passes.

Real TOTP verification enrolled an authenticator on a temporary test identity through Account security, verified its generated code, denied a fresh AAL1 session's write, accepted the same intent using AAL2, and removed the factor through the UI. Existing team accounts were not enrolled or forced into MFA. MFA enrollment is opt-in; enrolled identities require stronger assurance for writes/exports.

## Recovery and cleanup

A new encrypted application snapshot restored successfully into a fresh disposable local database, validating **921 referenced objects and 30 forced-RLS tables**. It included all new application tables, 2,233 point-in-time reports/cases and 3,541 case events. Managed Auth/provider secrets were excluded and were not restored. The archive predates the final synthetic MFA/compatibility reports and cleanup; it is a consistent snapshot, not a claim that every later synthetic mutation is included. The later index-only migration does not change its application data format. Private archive/key and machine reports remain under `.runtime/` and are not published.

Nine exact temporary Auth identities were deleted after their users, sites, owner grants and memberships were disabled and Auth bindings cleared. Optional tools were restored off through owner publication; export access was revoked through the UI. Configuration, direct-link, priority, report and audit history was retained in the isolated synthetic tenants.

Final original-data counters: **2,224 reports/cases and 3,511 events**, unchanged. Including all retained synthetic verification history, totals are 2,236 reports/cases and 3,544 events. Remaining active/Auth-bound users and active memberships in the two new test tenants: zero. The original active Auth-bound account count returned to one.

## Remaining outside acceptance

The software audit does not close physical Android/offline repetition, fluent-reviewed Odia, assistive/outdoor field testing, five-person setup/rehearsal, event-rule confirmation, sponsor interviews or approved response/consent/retention/grievance ownership. These remain explicit in [the epic audit](REMAINING_EPIC_AUDIT.md) and planning progress. No real pilot outcomes, production certification or model accuracy are claimed.
