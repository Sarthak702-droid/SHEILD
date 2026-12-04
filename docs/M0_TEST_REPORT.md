# SHIELD M0 implementation and validation

Evidence published 2026-12-04T07:19:30.504297+00:00. Client date: 4 December 2026.

All nine M0 implementation slices are present: E01 foundation, E13 shell/help/privacy, E02 intake, E03 sync, E04 media/worker, E14 own receipts/recovery, E05 review/assignment, E06 inspection/action/closure and E09 failure verification. Six epics have all listed automated criteria verified. E01, E02 and E09 retain manual acceptance requirements. This is a local synthetic demonstration, not a pilot or production approval.

## Recorded checks

- 14 backend integration tests passed against real PostgreSQL/PostGIS: scoped sessions/CSRF, negative access, RLS and composite constraints, replay and payload mismatch, transaction rollback, concurrent assignments, media validation/private expiry/fenced worker, result/closure versions, self-approval rejection, non-mitigation disposition, pending evidence and queue pagination.
- Five real-browser scenarios passed against the running Compose API/worker/database: actual browser process restart with offline photo recovery; four-role UI loop; quota/GPS/help recovery and 360px field routes; 20 offline submissions without duplicate IDs; interrupted photo upload followed by expired sign-in and original-author recovery.
- Original committed report/case response replayed three times after replacing the host API process with the Compose API.
- 100 labelled fictional fixtures accepted through the real API.
- Database plus private source/derivative media restored into a disposable database; checksums and 13 RLS policies verified. Original database was not overwritten.
- React/TypeScript production build, Docker image build and Compose startup/readiness passed. Runtime package versions are pinned in package-lock.json and backend/requirements.lock.
- The 20-save test found a draft-recovery race. Form interaction now waits for recovery; the 20-save regression passed after correction.

## Manual gates remaining

- Actual event prebuild/AI eligibility and real team availability have not been supplied.
- Repeat the complete report-to-disposition loop twice on a named physical Android phone, including browser restart, interrupted media, expired login, storage pressure and permitted account boundaries. Desktop viewport emulation is not physical-device evidence.
- Each of the five members must run the setup and explain their owned path; conduct the team rehearsal.
- Review keyboard/screen-reader/zoom and real outdoor usability beyond the automated layout checks before field claims.

## Evidence locations and reproduction

Run commands are in ../README.md. Backend cases: ../backend/tests/test_m0.py. Browser flows: ../frontend/tests/m0.spec.ts. Private machine reports: .runtime/backend-results.xml, browser-results.json, restart-result.json and restore-result.json. Repository-backed dashboard evidence: ../planning/implementation-progress.json. Actual silent role-flow browser recordings are in docs/demo/*.webm; these are recordings of real fixture behavior, not generated mock demos.

The product is at http://127.0.0.1:4180. The planning workspace is at http://127.0.0.1:4173/planning/. Refresh an older planning tab once; subsequent repository progress changes are polled every ten seconds. Local invited account identifiers and generated password are in .runtime/demo-accounts.json. Never include the private runtime directory in published artifacts.

## Constraints

AI/map/priority/related links/public marketing remain disabled M1. Exports, reviewed Odia and admin/settings remain P1. Help/privacy are available as required M0 screens. First preparation and authenticated sync need connectivity; clearing browser data can remove unsent work. Local media storage is a demo constraint. Backup timing here is a measured local drill, not a promised RPO/RTO. No government response, AQI, health benefit or production security certification is claimed.
