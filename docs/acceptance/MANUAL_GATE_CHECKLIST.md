# Manual acceptance gates

Prepared: 11 December 2026. Status: **pending; this document does not record completed field testing**.

Use this checklist with the [physical Android runbook](ANDROID_OFFLINE_TEST_RUNBOOK.md) and [blank result record](ANDROID_TEST_RECORD_TEMPLATE.md). Source of scope: [canonical plan](../../planning/PLAN.md), [all-epic audit](../REMAINING_EPIC_AUDIT.md), [hosted verification](../HOSTED_REMAINING_EPICS_VERIFICATION.md) and [operations/recovery notes](../HOSTED_OPERATIONS.md).

Software baseline already recorded: 100 backend tests, 62 Chromium scenarios, real hosted response-loop/role/MFA checks and an encrypted application restore of 921 objects / 30 forced-RLS tables. These do **not** close the human/device/operational gates below. Tests against one build/device do not certify later builds or all phones.

## How to close a gate

- Assign an actual person's name to the proposed owner role; do not leave responsibility as “the team.”
- Record `NOT RUN`, `PASS`, `FAIL` or `BLOCKED`, build/deployment, date, evidence location, tester and independent sign-off.
- Check a box only after its pass criteria and evidence are reviewed. A missing prerequisite is `BLOCKED`, not `PASS`.
- Keep recordings/logs in an access-controlled team location. Exclude passwords, OTPs, QR/setup keys, recovery keys and unrelated personal data.
- If a relevant fix changes the tested behavior, rerun the affected scenario and its downstream checks. Preserve the failed attempt and link the successful retest.

## Before claiming the physical-phone demonstration is accepted

| Gate | Proposed accountable owner | Pass criteria and required evidence | Status |
| --- | --- | --- | --- |
| M01 — two physical Android response loops | QA lead + field testers | Two separate report → offline restart → sync → inspection → mitigation → independent closure → reporter outcome runs pass on a named actual phone. Run A includes a source photo; Run B exercises denied permissions/landmark/no-source-photo fallback. Capture the evidence IDs in the runbook. Inspector and contractor offline result saves are tested too. | ☐ Pending |
| M02 — field/device usability | UX/QA lead | Record device/Android/browser versions, portrait/landscape, enlarged text/zoom, on-screen keyboard, TalkBack reading/focus, permission messages, touch targets and nonhazardous outdoor readability. Test supported device/browser variants; record exclusions. No inaccessible recovery control or hidden required field. | ☐ Pending |
| M03 — five-member setup and rehearsal | Team lead | All five named members run the documented setup in their own environment, demonstrate their owned path and explain a complete source-to-disposition journey. Record one complete team handoff rehearsal, questions/failures and an actual fallback video. | ☐ Pending |
| M04 — event eligibility and capacity | Team/event lead | Obtain the organizer's current prebuild/AI-assistance rules, record source/date and disclose existing work as required. Confirm actual availability and permitted presentation/build scope; resolve the planning capacity gap without silently cutting evidence integrity. | ☐ Pending |

Completion of M01 closes only the declared physical Android evidence. M02–M04 and the pilot gates retain their own status.

## Before community or supervised real-data pilot use

| Gate | Proposed accountable owner | Pass criteria and required evidence | Status |
| --- | --- | --- | --- |
| P01 — sponsor and real response ownership | Pilot/sponsor lead | A named organization and actual responder accept the corridor/site, staffed window, escalation route, independent closure reviewer and reachable contact. Agreed response targets are labelled targets until measured. No anonymous/public intake is enabled without approved ownership and safe reporting arrangements. | ☐ Pending |
| P02 — field discovery and process baseline | Pilot research lead | Record the PRD discovery work: 5 officers/EHS staff, 5 residents/workers and 2 budget owners, with appropriate consent and protected notes. Map the existing reporting/response process and actual constraints; record unavailable participants or changes to the research plan. | ☐ Pending |
| P03 — privacy, consent and grievance approval | Named policy owner + sponsor | Approve purpose, fields/photos/locations collected, role/site access, reporter-identity exceptions, consent/notice language, retention/deletion, grievance/contact, escalation and data-access handling. Record version/date and approvers. Define shared-device/lost-device handling; online revocation does not remotely erase disconnected caches. | ☐ Pending |
| P04 — reviewed Odia | Fluent Odia reviewer + UX lead | Review the actual reporting, receipt/status, permissions, errors, sync/recovery, Help and Privacy strings. Approved translations must then be implemented and checked on the phone for fonts, layout, offline availability and input preservation on language change. No untranslated recovery path or blank fallback. The current draft Odia option (marked "Draft – review pending" in the UI, translated without fluent review) is not evidence of completed Odia support; review its strings in `frontend/src/i18n.ts`. | ☐ Pending |
| P05 — managed Auth/project recovery | Identity/infrastructure owner | Demonstrate the approved recovery process for managed identities, provider/redirect configuration and required project secrets/settings in an isolated environment. Document access, MFA recovery and escalation. The existing application archive excludes Auth/provider secrets and is not a full Supabase project recovery. | ☐ Pending |
| P06 — recurring off-machine recovery | Backup owner + independent witness | Approve backup frequency, destination, retention and recovery objectives. Verify recurring encrypted off-machine captures, separately recoverable key custody, access controls and an isolated restore of referenced media plus database. Record actual backup age, restore time and data loss; a single prior upload/restore does not prove a recurring schedule or promised RPO/RTO. | ☐ Pending |
| P07 — identity, sender and credential decisions | Identity/security owner | Review real team invitation/site/role mapping, MFA enrollment/recovery policy, verified sending domain, credential inventory and outstanding Google/SMTP rotation decisions. Verify replacements before approved retirement of old credentials. Resolve the existing leaked-password-protection setting through an authorized configuration/plan decision or documented risk acceptance. Record decisions without copying secrets into evidence. | ☐ Pending |
| P08 — monitoring and incident ownership | Operations lead | Name the primary/backup operator, incident contact, support window, alert destinations and escalation. Demonstrate a permitted test alert and recovery handoff; confirm access to runtime/worker/delivery logs and private evidence. Define who disables compromised access and handles lost devices. | ☐ Pending |
| P09 — site/reference provenance | Site owner + data steward | Approve real corridor/buffer data, source/licence/date and verification of sensitive-place coordinates. Keep illustrative data labelled synthetic; unknown reference data stays unknown. Check visibility/scope and correction/audit ownership before operational use. | ☐ Pending |
| P10 — training and measured pilot outcomes | Pilot lead | Record training of the planned cohort (approximately 10 participants, or a documented revised cohort), baseline intake/review times, response quality, drop-offs, incidents and actual support cost. Operate the supervised phases and make an evidence-based continuation/funding decision. PRD 30% time reduction / ≥95% closure quality remain proposed targets until measured. | ☐ Pending |

Needs-information/reply stays unavailable until a separately approved, reachable contact/reply process and its audited implementation exist. A configured free-text response contact alone does not establish that workflow.

## Conditional gate: only if enabling an actual AI model

- [ ] A named owner approves model purpose, licence, provenance and locally relevant consented evaluation data.
- [ ] Grouped held-out evaluation and human-only versus assisted-review comparison are recorded, including abstention/unavailable cases and practical usefulness.
- [ ] Suggestions remain secondary and cannot create measurements, source attribution, legal findings or automatic closure.

While no evaluated model is configured, keep model operation disabled and the UI's honest `unavailable` behavior. Do not block the required manual response loop on an AI demonstration.

## Sign-off register

Copy a row for every gate; leave all pending gates unchecked above until reviewed.

| Gate ID | Actual owner | Tester / witness | Status | Build + test date | Evidence reference | Open defect / decision | Approver + date |
| --- | --- | --- | --- | --- | --- | --- | --- |
| — | — | — | NOT RUN | — | — | — | — |

Demo acceptance decision: **NOT SIGNED OFF**
Pilot acceptance decision: **NOT SIGNED OFF**
Decision owner / date / approved scope: ____________________
