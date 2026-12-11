# PRD and epic completion audit — 11 December 2026

The controlling scope is Document 05, reconciled with the PRD, Brand/UX, Technical Blueprint and System Design documents in `planning/sources/`. The canonical backlog remains `planning/PLAN.md`; this report distinguishes shipped software from outside acceptance evidence. The application continues to label itself a synthetic demonstration with no live sponsor response.

## Epic-by-epic disposition

| Epic | Software disposition | Evidence / outside requirement |
| --- | --- | --- |
| E01 — identity and tenant foundation | Implemented: managed identity, current site/role resolution, forced tenant RLS and atomic audit | Backend authorization tests and actual managed sessions; five team members' own setup/explanation remains unrecorded |
| E02 — safe offline source | Implemented: atomic draft/blob/outbox, no-photo and landmark alternatives, cached configuration, permission/storage recovery | Actual Chromium restart and offline scenarios; named physical Android acceptance remains required |
| E03 — reliable sync | Implemented: immutable source commands, stable IDs, dropped-response replay, auth pauses and bounded retry | Backend/browser suites and live source receipt; category revisions are preserved, including canonical pre-revision queued input |
| E04 — private media and processing | Implemented: scoped reservations, real byte validation, lease-fenced processing/retry, replacement and original downloads | Live hosted worker processing and private original checksum, plus local media/lease regressions |
| E05 — reviewer queue and assignment | Implemented required workflow, deterministic pagination, current permissions, versioned review/assignment | Real role-scoped queue and live case; needs-information/reply remains unavailable until an approved reachable reply/contact process exists |
| E06 — inspection, mitigation and closure | Implemented task-kind checks, proof readiness, independent closure, rework and reopen | Live report → inspection → mitigation proof → separate closure reviewer; self-approval denied |
| E07 — explainable priority | Implemented behind owner-published default-off site flag: rule v1, unknown intervals, provenance/history, reasoned override and bounded ranked queue | PRD worked example returns 71; scope and changed-page snapshot regressions; live interval/override checks. Score is inspection order, never AQI or harm probability |
| E08 — private exports | Implemented separate audited export grant, current-reviewer checks, filtered real snapshots, CSV escaping, printable summaries and 15-minute expiry | Generation/download/print reauthorize; per-actor privacy and revocation tests; actual live CSV download |
| E09 — failure testing/release | Automated software checks implemented; manual acceptance remains open | Full backend/browser suites, hosted role loop and recovery drill; physical Android twice, event rules and five-member rehearsal cannot be inferred from desktop tests |
| E10 — optional map and visual cues | Map implemented with authorized dates/site, rounded coordinates, uncertainty, linked list, attributed tiles and vector fallback. Visual panel explicitly returns unavailable without an evaluated model | Default-off site flags; live map/fallback and honest unavailable state. No model accuracy or concentration claim; model training/evaluation is not fabricated |
| E11 — pilot governance | Outside operational work remains open | Named sponsor/responders, interviews, corridor/response windows, consent, identity exceptions, retention, grievance and measured outcomes require actual participants and agreements |
| E12 — pilot hardening/evaluation | Software includes TOTP enrollment/step-up, live session revocation, bounded offline access, original-author protection, scoped cache handling and private recovery tooling | Local and hosted security checks. Fluent-reviewed Odia, physical/assistive/outdoor device matrix, recovery ownership and any model evaluation remain external acceptance work |
| E13 — shared shell and help | Implemented shared identity, field/console routes, cached English Help/Privacy and denied-route recovery | Server authority and role navigation tests; no anonymous intake or dead feature routes |
| E14 — receipts and interruption recovery | Implemented stable local/server receipts, private history, media/delivery/case distinction and preserved unsent intent | Browser restart, expired-login, quota, storage, stale intent and original-author tests |
| E15 — access and approved configuration | Implemented invitation email, explicit verified acceptance, role/site grants/revocation, immutable configuration proposals and owner publication | Prior actual email acceptance and current authorization/configuration regressions; administrator cannot self-promote or silently become a proof reviewer |
| E16 — public explanation | Implemented current project landing page with purpose, roles, workflow, limitations and implemented sign-in/help/privacy links | Desktop/mobile, reduced-motion, keyboard and axe checks. The current landing implementation is enabled by default and can be disabled explicitly; private intake remains invited-only |
| E17 — related observations | Implemented default-off direct 250m/24h candidate review and reasoned links | Own receipts/original cases retained; A–B–C is not transitively merged, repeated exact bytes do not prove independence/fraud, and cross-scope access is denied |

## Source traceability

- E07: Document 01 p.10; Document 03 p.20; Document 05 p.15 / FEAT-15.
- E08: Document 01 p.9 / FR12; Document 03 p.15; Document 05 p.17 / FEAT-20.
- E10: Document 01 p.8; Document 03 p.21; Document 05 p.16 / FEAT-17, FEAT-18.
- E11/E12: Document 01 pp.16–18; Document 03 pp.23,26,28; Document 04 pp.14–15; Document 05 pp.17,25 / FEAT-19.
- E13–E17: Document 05 pp.6–7,12,16–17,19–20 / FEAT-01,02,05–08,16,19,21,22.
- Required response-loop boundaries and exact acceptance journeys: Document 05 pp.22–24 / API-E01…E06 and AC-01…AC-12. Brand, safe field UX and truthful receipt limitations follow Document 02.

## Release controls and observed fixes

Optional review tools remain disabled for existing sites unless a designated owner publishes their configuration. Live verification enables them only in an isolated synthetic site, then restores its defaults. No original operational membership, evidence or site boundary is changed by the acceptance fixture.

The current release resolves a configuration compatibility gap: newly accepted unversioned choices resolve current policy, while canonical pre-revision queued choices removed from current policy retain their approved revision-1 path. Replays keep the original payload hash and receipt. New arbitrary choices remain invalid.

The Vercel CSP now matches the application's explicitly permitted OpenStreetMap image hosts. Map failure retains the private linked list and vector view; tiles are not bulk-cached for offline use. A live 360px check also exposed overflowing sensitive-place provenance; the notice now stacks and wraps, with a dedicated long-text browser regression.

## Acceptance that remains external

No physical Android run, fluent Odia review, sponsor interview, pilot baseline, measured service outcome, production certification or evaluated AI result is claimed. Before community use, record the named responder and staffed window, signed-off consent/retention/grievance process, assistive/outdoor/device evidence, team rehearsal and recovery/monitoring ownership. Software cannot manufacture these approvals or observations.

Final deployment, test counts, live checks, cleanup and recovery evidence are recorded in [hosted verification](HOSTED_REMAINING_EPICS_VERIFICATION.md). Execute remaining human/device work using the [manual gate checklist](acceptance/MANUAL_GATE_CHECKLIST.md) and [physical Android runbook](acceptance/ANDROID_OFFLINE_TEST_RUNBOOK.md); procedures do not constitute completed acceptance.
