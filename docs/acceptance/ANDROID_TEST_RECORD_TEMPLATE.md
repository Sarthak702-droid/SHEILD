# Android acceptance record — copy before each test session

Status: **NOT RUN**. Blank cells are not passes. Procedure: [Android runbook](ANDROID_OFFLINE_TEST_RUNBOOK.md). Gate register: [manual checklist](MANUAL_GATE_CHECKLIST.md).

## Session identity

| Field | Actual value |
| --- | --- |
| Session ID / date / time zone | — |
| Live/staging URL and deployment ID | — |
| Phone manufacturer / model / device alias | — |
| Android / Chrome versions | — |
| Mode: normal Chrome tab / installed PWA / shortcut | — |
| Which app/browser process was force-stopped | — |
| Battery / free storage / battery-saver setting | — |
| Wi-Fi/mobile provider and network-switch conditions | — |
| Test site ID/name; fixture/configuration revision | — |
| Optional review flags / actual model state | — |
| Tester / independent witness / coordinator | — |
| Private evidence location / access owner / retention decision | — |

Use test aliases or protected identity references below; never paste passwords, OTPs, tokens or MFA setup/recovery secrets.

| Actor | Test identity reference | Site/role confirmed | Device/session | Prepared online |
| --- | --- | --- | --- | --- |
| R — reporter | — | NOT RUN | — | NOT RUN |
| I — inspector | — | NOT RUN | — | NOT RUN |
| C — contractor | — | NOT RUN | — | NOT RUN |
| V — separate reviewer | — | NOT RUN | — | Online reviewer |
| A — coordinator | — | NOT RUN | — | — |

## Two-run register

| Field | Run A — photo path | Run B — denial/fallback |
| --- | --- | --- |
| Run ID | — | — |
| Start/end timestamps | — | — |
| Local client-report ID / receipt URL before sync | — | — |
| Canonical report ID / case ID after sync | — | — |
| Source photo count / actual supported formats | — | — |
| GPS source/accuracy, or actual denial + landmark | — | — |
| Offline save timestamp / local receipt label | — | — |
| Force-stop time / still-offline reopening time | — | — |
| Same photo/location-or-landmark/note recovered | NOT RUN | NOT RUN |
| Receipt timestamp / actual media states and elapsed time | — | — |
| One logical source/case confirmed; verification method | NOT RUN | NOT RUN |
| Inspection task/result ID + assignee | — | — |
| Inspection offline save/restart/sync evidence | NOT RUN | NOT RUN |
| Mitigation task/result ID + assignee | — | — |
| Action offline save/restart/sync evidence | NOT RUN | NOT RUN |
| Proof media ID/state or reviewed exception | — | — |
| Separate closure-review request acknowledged | NOT RUN | NOT RUN |
| Proof-author identity reference | — | — |
| Closure-reviewer identity reference (must differ) | — | — |
| Closure case version/time / reason reference | — | — |
| Reporter refreshed same case to reviewed outcome | NOT RUN | NOT RUN |
| Pending operations at completion | — | — |
| Run result: PASS / FAIL / BLOCKED / NOT RUN | NOT RUN | NOT RUN |

A second receipt refresh is not Run B. A no-photo run does not establish photo recovery. Record an additional GPS-retention variant if neither main run preserved an actual GPS fix.

## Checkpoint evidence

Copy rows for both runs. Record the actual observed label/state, not only the expected one.

| Run / step or evidence ID | Actual result + timestamp | PASS / FAIL / BLOCKED / NOT RUN | Recording timecode / screenshot / private log reference | Defect / retest reference |
| --- | --- | --- | --- | --- |
| A / E01–E02 preparation and real disconnection | — | NOT RUN | — | — |
| A / E03–E04 source save and offline process restart | — | NOT RUN | — | — |
| A / E05 receipt, media and one case | — | NOT RUN | — | — |
| A / E06 inspection offline recovery and acknowledgment | — | NOT RUN | — | — |
| A / E07 action/proof recovery and review request | — | NOT RUN | — | — |
| A / E08–E09 independent closure and reporter outcome | — | NOT RUN | — | — |
| B / E01–E02 preparation, denial and disconnection | — | NOT RUN | — | — |
| B / E03–E04 source save and offline process restart | — | NOT RUN | — | — |
| B / E05 receipt, no-photo state and one case | — | NOT RUN | — | — |
| B / E06 inspection offline recovery and acknowledgment | — | NOT RUN | — | — |
| B / E07 action/proof or exception, review request | — | NOT RUN | — | — |
| B / E08–E09 independent closure and reporter outcome | — | NOT RUN | — | — |

## Recovery / access cases

| Scenario | Actual observation | Status | Evidence / prerequisite / defect |
| --- | --- | --- | --- |
| F01 interrupted photo upload | — | NOT RUN | — |
| F02 repeated sync / stable IDs | — | NOT RUN | — |
| F03 genuinely expired/revoked test session | — | NOT RUN | — |
| F04 wrong actor with queued work | — | NOT RUN | — |
| F05 online role revocation and deliberate recovery | — | NOT RUN | — |
| F06 stale task / preserved intent | — | NOT RUN | — |
| F07 oversized/rejected photo and replacement | — | NOT RUN | — |
| F08 wrong scope / independent proof decision | — | NOT RUN | — |
| F09 optional tools off / approved map fallback | — | NOT RUN | — |
| F10 controlled storage failure | — | NOT RUN | — |
| Additional GPS retention, if required | — | NOT RUN | — |

For an exact committed-but-response-lost test, record fault injection, server commit evidence and the same client/operation IDs separately. Do not label a generic radio interruption as that precise failure.

## Defect and retest log

| Defect ID | Reproduction / affected run+step | Expected vs actual | Build/device | Evidence | Owner | Fix build / retest / result |
| --- | --- | --- | --- | --- | --- | --- |
| — | — | — | — | — | — | — |

Critical blockers include lost source/proof, false received state, duplicate logical records, cross-scope exposure and self-approved proof. Preserve failed evidence and the unsent device state; do not delete or rewrite source records to hide a failure.

## Cleanup and sign-off

- [ ] R/I/C pending operations are zero; server acknowledgment and required proof states checked.
- [ ] Private evidence and source/case/task IDs preserved; no login/MFA secrets included.
- [ ] Coordinator reviewed cleanup; only declared test identities/site/configuration affected.
- [ ] Test access revoked/disabled as appropriate; source/audit history retained.
- [ ] Two complete runs and any required retests independently reviewed.

Tester name / date: ____________________  
Independent witness / date: ____________________  
M01 decision: **NOT SIGNED OFF**  
Approved build/device/mode/scope and exclusions: ____________________  
Other manual gates still pending: ____________________

Update the gate checklist only after the decision is signed. Do not mark physical Android, reviewed Odia or pilot readiness complete from an empty template or desktop test result.
