# Document 05: detailed analysis and epic reconciliation

Document 05 is source material for this planning update. Its copy-ready coding prompt and MUST statements describe proposed product behavior; they do not authorize building or publishing the product. The existing delivery dashboard remains a separate planning tool.

Read all 31 pages. Combined source register: five PDFs, 137 pages. The document specifies intended behavior; it does not provide shipped code, field validation or measured performance.

## Product and release interpretation

One responsive React/TypeScript frontend has two role-specific workspaces with one FastAPI/PostgreSQL backend. Twelve M0 screen/route entries serve the required loop. Two M1 and three P1 entries stay out of normal navigation until built. M0 has FEAT-01..FEAT-14 plus FEAT-19 English; M1 has FEAT-15..FEAT-18 and FEAT-22; P1 includes reviewed Odia, private exports and access/settings.

The prohibition on a generic product /dashboard concerns the proposed operational app. This delivery planning dashboard is intentionally retained as requested. The copy-ready AI prompt in section 21 was analyzed as source content and was not executed.

## Changes from the prior plan

### One product, two workspaces

Before: One PWA and a reviewer workflow, without a complete route manifest.

Now: One shared React frontend: /app/* field PWA and /console/* reviewer console. No separate native project or data store.

Impacted epics: E01, E13. Source: [Document 05, p. 3](../05_SHIELD_Website_App_Feature_Specification.pdf#page=3).

### Priority and related links move to M1

Before: E07 was core; duplicate linking and needs-information appeared in E05.

Now: E07 priority and E17 related observations are optional, default off. M0 queue is needs-review first, then received_at and id. Needs-information awaits a real P1 reply workflow.

Impacted epics: E05, E07, E17. Source: [Document 05, p. 13](../05_SHIELD_Website_App_Feature_Specification.pdf#page=13).

### Exports and reviewed Odia move to P1

Before: E08 exports and reviewed Odia key flow were in the initial core plan.

Now: E08 is pilot-only. M0 requires tested English; reviewed Odia is a community pilot gate, with no unreviewed translation claim.

Impacted epics: E02, E08, E12. Source: [Document 05, p. 17](../05_SHIELD_Website_App_Feature_Specification.pdf#page=17).

### Six explicit API gaps

Before: Document 03 omitted credential verification, own lookup, task detail and a precise mitigation/proof handoff.

Now: API-E01..API-E06 now have method, request/response, authority, version ownership, acceptance and epic mappings. They are specifications, not shipped endpoints.

Impacted epics: E01, E03, E04, E05, E06, E14. Source: [Document 05, p. 22](../05_SHIELD_Website_App_Feature_Specification.pdf#page=22).

### New shell, receipts and pilot configuration epics

Before: Help/privacy, exact role routing, own-report lookup and admin configuration were distributed or implicit.

Now: E13 covers shell/help/privacy; E14 own reports and recovery; E15 pilot access/configuration; E16 optional explanation page; E17 optional links.

Impacted epics: E13, E14, E15, E16, E17. Source: [Document 05, p. 6](../05_SHIELD_Website_App_Feature_Specification.pdf#page=6).

### Capacity is now an explicit risk

Before: Nine original core epics were allocated 96 person-hours.

Now: Re-estimated mandatory work totals 110 person-hours versus 96 available: a 14-hour planning gap. No M1 work is committed. Confirm additional capacity or explicitly agree a smaller demonstration; do not claim the full M0 suite passed if paths were omitted.

Impacted epics: E09, E13, E14. Source: [Document 05, p. 27](../05_SHIELD_Website_App_Feature_Specification.pdf#page=27).

## Capacity and delivery decisions

The revised M0 estimate is 110 person-hours, 14 above the assumed 96 focused hours. These are planning estimates by this review, not numbers promised by the PDF. Existing E07/E08 move out of M0; new shell/receipt work and explicit API contracts add effort. Optional features receive no committed allocation. Dates are tentative until actual availability and event eligibility rules are confirmed. Extra capacity or an explicitly smaller demo must resolve the gap. All applicable AC paths remain required for claiming the full M0 release.

Dependency order: E01 → E13; E01/E02 → E03 → E04; E02/E03/E13 → E14; E03/E04 → E05 → E06; all mandatory slices → E09. Draft contracts can overlap, but accepted dependent behavior must follow upstream proof.

## Canonical problem coverage

- P01: Lost or delayed disconnected observation
- P02: Missing usable location, time or evidence
- P03: Scattered reports with no clear review order
- P04: No named next-action owner
- P05: Unreviewed completion or missing history
- P06: Reporter cannot see disposition
- P07: Identity exposure and retaliation risk
- P08: Language, typing and device friction
- P09: Photos/counts mistaken for measured pollution
- P10: Retry duplicates and concurrent overwrite

## Exact screen registry

| Screen | Route | Surface | Release | Epics |
|---|---|---|---|---|
| PUB-01 | `/` | Public | M1 | E16 |
| PUB-02 | `/privacy` | Public/cached | M0 | E13 |
| PUB-03 | `/help` | Public/cached | M0 | E13 |
| AUTH-01 | `/login` | Shared | M0 | E01, E13 |
| NAV-01 | `/app` | Shared redirect | M0 | E13 |
| FIELD-01 | `/app/report` | Field | M0 | E02 |
| FIELD-02 | `/app/reports` | Field | M0 | E14 |
| FIELD-03 | `/app/reports/:client_report_id` | Field | M0 | E14 |
| SYNC-01 | `/app/sync` | Field | M0 | E03, E14 |
| TASK-01 | `/app/tasks` | Field | M0 | E06 |
| TASK-02 | `/app/tasks/:task_id` | Field | M0 | E06 |
| REVIEW-01 | `/console/review` | Console | M0 | E05 |
| CASE-01 | `/console/cases/:case_id` | Console | M0 | E05, E06 |
| MAP-01 | `/console/map` | Console | M1 | E10 |
| EXPORT-01 | `/console/exports` | Console | P1 | E08 |
| ACCESS-01 | `/console/access` | Console | P1 | E15 |
| SETTINGS-01 | `/console/settings` | Console | P1 | E15 |

## Feature-by-feature analysis

### FEAT-01: Invited sign-in and role routing

Release: M0. Problems: P07, P08. Screens: AUTH-01, NAV-01. Epics: E01, E13. Source p. 10.

User: All invited actors.

Fields/context: Identifier, password; server-resolved memberships.

Behavior: Sign in; recover expired access without deleting drafts.

Detailed source contract:

FEAT-01: Invited sign-in and role routing
 Problem P07/P08. User all invited actors. Location AUTH-01 then NAV-01. Purpose: connect
 actions to the right permitted person without forcing users to choose their authority. MUST show
 identifier/password inputs for seeded demo accounts and one Sign in action. Use existing
 secure session handling; GET /api/v1/session resolves identity/memberships. Public
 self-registration is disabled. The exact credential-verification route was not defined in document
 03; section 16 defines the required explicit extension. On success route reporter to FIELD-01,
 inspector/contractor to TASK-01, reviewer to REVIEW-01. A missing site membership shows a
 blocking 'Access not configured' state with Help and sign-out, not an empty operational
 dashboard. First login/enrollment needs connectivity. Offline users may access only previously
 permitted cached work under policy; no simulated new server login. Acceptance: seeded
 reviewer cannot become inspector/admin by changing a URL/body role. Expired login preserves
 pending drafts and blocks unauthorized server mutation. MUST NOT implement Aadhaar, public
 signup, social login or a role selector that grants access.

### FEAT-02: Contextual capture guidance

Release: M0. Problems: P02, P07, P08. Screens: FIELD-01, PUB-03, PUB-02. Epics: E02, E13. Source p. 11.

User: Reporters and permitted field staff.

Fields/context: Safe photo guidance, landmark fallback, notice.

Behavior: Reach cached help without losing work.

Detailed source contract:

FEAT-02: Contextual capture guidance
 Problem P02/P07/P08. User reporter/facilitator and field staff. Location two short lines near
 FIELD-01 photo/location controls; full instructions in cached PUB-03. MUST explain that evidence
 is optional if capturing is unsafe, location can use a landmark, and a saved offline report is not
 received yet. Avoid a multi-slide onboarding tour before each report. A brief privacy notice links
 to PUB-02; no compulsory name/phone field in the seeded/assisted demo flow. Acceptance:
 camera/GPS denial does not block reporting with permitted alternatives; user can reach help
 without losing draft. MUST NOT encourage entry into mine property, photographing drivers
 closely, recording while driving or collecting medical symptoms.

### FEAT-03: Structured safe report

Release: M0. Problems: P02, P08. Screens: FIELD-01, FIELD-03. Epics: E02. Source p. 11.

User: Reporter or permitted staff.

Fields/context: category, observed_at, location/landmark, accuracy/source, note ≤2,000, optional ≤3 JPEG/PNG.

Behavior: Capture/skip → confirm → atomic local save.

Detailed source contract:

FEAT-03: Structured report with safe photo option
 Problem P02/P08. Location FIELD-01. User reporter or permitted staff. Three task stages on one
 route: capture/skip -> confirm -> local receipt. Stages are form state, not separate products or
 hidden mandatory signup steps. Fields: category enum dust_event/road_condition/other, default
 dust_event; observed_at default now and editable; location GPS/pin or nonempty landmark;
 accuracy/source shown when available; description optional, max 2,000 characters; source
 photos optional, max three accepted JPEG/PNG files at configured limit. Server validates actual
 bytes. GPS timeout exposes fallback instead of an indefinite spinner. On Save generate stable
 client_report_id once, persist through FEAT-04, and open FIELD-03 using that ID. No internet
 wait is required to acknowledge a successful local transaction. Server acceptance uses POST
 /reports; photo upload uses report media reservation then upload/complete, separate from
 source metadata. Acceptance: photo-less report plus landmark can be saved; missing location
 AND blank landmark fails with an inline error; repeated save/retry does not create a second
 logical report. MUST NOT request severity as if it were clinical risk, estimated PM2.5 or alleged
 offender identity.

### FEAT-04: Durable save and explicit sync

Release: M0. Problems: P01, P10. Screens: FIELD-01, SYNC-01. Epics: E02, E03, E04. Source p. 11.

User: Permitted field roles.

Fields/context: client_report_id, operation_id, blob references, pending/auth state.

Behavior: Foreground same-ID retry; quota failure never reports success.

Detailed source contract:

FEAT-04: Local durable save and explicit synchronization
 Problem P01/P10. Location FIELD-01 save, shared pending label and SYNC-01. Users permitted
 field roles. MUST persist draft, blob references and command in one IndexedDB transaction.
 Show 'Saved on this device; not received yet' only after it completes. Show pending count and
 per-item retry/auth state. Sync now explicitly processes the same operation IDs; reconnect
 attempts are foreground-safe. Background sync is an enhancement only. Server receipt and
 media readiness are separate. Once source metadata is accepted, show 'Report received; photo
 still waiting' where applicable. A worker validation failure shows which photo needs replacement
 without deleting the report. Newer case conflicts show current state and retain local intent.
 Acceptance: save offline, close/reopen on the declared test phone, reconnect, retry three times:
 one report/case survives, photo state remains honest. Simulate quota failure: no false saved
 toast. MUST NOT promise survival after the user clears site data, loses the device or every
 browser's background process is stopped.

### FEAT-05: Own receipt and disposition

Release: M0. Problems: P06, P09. Screens: FIELD-02, FIELD-03. Epics: E14, E03. Source p. 12.

User: Own authenticated reporter.

Fields/context: Local ID, observed/received time, media state, refresh and disposition.

Behavior: Open own local receipt offline; refresh permitted server status.

Detailed source contract:

FEAT-05: Own receipts and case disposition
 Problem P06/P09. Location FIELD-02 list and FIELD-03 detail. Reporter sees only own permitted
 observations, including local-only ones. List row: short display ID, observed time, landmark,
 delivery label, attachment label and case disposition if received. Detail top: local receipt
 ID/client_report_id; received_at only if acknowledged; media readiness; last successful refresh;
 next safe action. Case timeline uses resident-readable labels and a closure reason without
 private staff contacts. Reporter receipt lookup maps own client_report_id to canonical
 report/case IDs. Do not expose another reporter's record through a sequential receipt URL. A
 public bearer-receipt endpoint is NOT included in M0. If a future public system uses secret
 receipt tokens, define security/expiry separately. Acceptance: own local receipt opens offline;
 received status never appears before server acknowledgment; another seeded reporter cannot
 read it. 'Closed' means reviewed disposition, not 'air is safe'. A later renewed-observation action
 must create a new report instead of rewriting old evidence.

### FEAT-06: Permission and interruption recovery

Release: M0. Problems: P01, P02, P08. Screens: FIELD-01, SYNC-01. Epics: E02, E14. Source p. 12.

User: Field roles.

Fields/context: Permission, storage, auth and unsaved-change states.

Behavior: Choose fallback/retry/re-authenticate without ownership transfer.

Detailed source contract:

FEAT-06: Permission denial and interrupted-work recovery
 Problem P01/P02/P08. Location inline on FIELD-01; recovery list in SYNC-01. User field roles.
 Camera denied -> gallery or no-photo path. GPS denied/inaccurate -> landmark/manual pin
 with source/quality. Login expired -> preserve queue and sign in. Photo rejected -> retain
 metadata and replace attachment through supported endpoint. Storage full -> explicit
 cannot-save state, preserve entered text in current view where possible, allow photo removal
 and retry. MUST autosave meaningful draft edits only when local storage actually succeeds. On
 navigation away with unsaved changes or logout with queued items, explain the consequence;
 do not silently expose one actor's drafts to the next actor on a shared device. Define clear
 single-actor demo device scope; pilot shared-device recovery requires further policy.
 Acceptance: each listed failure has a visible next action and no fake success. MUST NOT silently
 discard failed records or automatically reassign their ownership to whichever user next logs in.

### FEAT-07: Scoped review queue

Release: M0. Problems: P03, P07. Screens: REVIEW-01. Epics: E05. Source p. 12.

User: Site reviewer.

Fields/context: Case state/date filters, bounded page, received_at/id order.

Behavior: Open case; pending/no/rejected photo remain distinct.

Detailed source contract:

FEAT-07: Scoped review queue
 Problem P03/P07. Location REVIEW-01; default reviewer destination. MUST load cases for the
 server-authorized site scope, not every organization. Columns on desktop: display ID,
 landmark/approximate location, observed/received age, delivery/evidence completeness,
 review status, assignee/due state and next action. On narrow screens convert to readable
 rows/cards; do not hide state behind hover. M0 ordering is needs-review first, then received
 time/id with deterministic tie-breaking; do not fabricate priority scores if FEAT-15 is off. M0
 filters: case state and received date; site switch only when the user has several memberships.
 Load a bounded page, with loading/error/empty states. Selecting a row opens CASE-01. A
 pending photo is visibly different from no photo and rejected photo. Acceptance: new synced
 metadata appears once; unseen site cases do not appear; filters have real query behavior.
 MUST NOT build a dashboard of users, revenue, health scores or total pollution estimates.

### FEAT-08: Evidence-first case detail

Release: M0. Problems: P02, P05, P09. Screens: CASE-01. Epics: E04, E05. Source p. 13.

User: Reviewer and permitted staff.

Fields/context: Original metadata, media, source quality, state/version, tasks, timeline.

Behavior: Independently load panels; permitted next action above optional AI.

Detailed source contract:

FEAT-08: Evidence-first case detail
 Problem P02/P05/P09. Location CASE-01, central evidence area above optional AI panel. User
 authorized reviewer and scoped staff where policy allows. MUST show original report metadata,
 permitted photo/derivative, observed_at, received_at, location source/accuracy, landmark,
 current case state/version, tasks and immutable timeline. Lazy-load original/high-resolution
 media. Public URLs or public bucket listing are forbidden. Show capture/source uncertainty; an
 image hash is not proof of location. Action panels depend on role and state: review, assignment,
 create mitigation task, review closure or reopen. A panel is an operation on the same case, not
 a separate duplicate case. AI suggestions, if enabled, remain secondary and explicitly
 unavailable when processing fails. Acceptance: case still works with map/AI off; media failure
 does not blank the whole page; stale data has refresh/conflict behavior. MUST NOT label a
 model output 'pollution verified', 'safe' or a measured AQI.

### FEAT-09: Human review and clarification

Release: M0. Problems: P02, P03, P09. Screens: CASE-01. Epics: E05, E11. Source p. 13.

User: Authorized reviewer.

Fields/context: accept_for_inspection/unsupported, visual relevance, note, expected_version.

Behavior: Accept or reject with reason; clarify location in note; P1 for real replies.

Detailed source contract:

FEAT-09: Human review and location clarification
 Problem P02/P03/P09. Location CASE-01 review panel. Reviewer checks whether evidence is
 relevant and whether the location is usable for inspection. M0 review fields: decision
 accept_for_inspection or unsupported, visual relevance relevant/uncertain/not_relevant, review
 note and expected_version. Location clarification in M0 is an explicit review note/instruction
 with source uncertainty preserved; it does not silently rewrite the submitted coordinates. If the
 location is inadequate, record that limitation and do not invent a precise point. A
 needs_information decision is P1 unless an approved real reply/contact workflow exists. Do not
 create an unreachable request-for-information state when nobody can answer it. Original source
 facts remain unchanged. A future corrected-location record requires its own audited contract;
 arbitrary map dragging MUST NOT modify source evidence. Acceptance: unsupported requires a
 reason; accepted report can move to assignment; unknown/poor location remains visible and
 cannot create a precise hotspot. Related-case linking is allowed only if FEAT-16 is enabled, not
 as an unimplemented button in M0.

### FEAT-10: Named inspection assignment

Release: M0. Problems: P04, P10. Screens: CASE-01, TASK-01. Epics: E05. Source p. 13.

User: Reviewer/supervisor.

Fields/context: assignee_id, due_at, inspection task kind, instructions, CASE version.

Behavior: Create one permitted task; conflict on stale assignment.

Detailed source contract:

FEAT-10: Named inspection assignment
 Problem P04/P10. Location CASE-01 assignment panel, after permitted review. User
 reviewer/operational supervisor. Fields: assignee_id from active authorized inspectors, due_at,
 task_kind='inspection', instructions and expected_version. Show selected case landmark and
 uncertainty near instructions so the reviewer does not assign a precise-looking but unlocated
 event. Use POST /cases/{id}/assign from document 03; server creates the task/event
 transactionally. On success update the case and visible task owner; the same task appears in
 inspector TASK-01 after refresh/sync. Due time is a plan, not a guarantee of site response.
 Reassignment requires permission, current version and preserved history; detailed
 reassignment UI may follow in P1 if not implemented through the supported command.
 Acceptance: unrelated-site/inactive user is rejected; a stale-version request conflicts; repeated
 submit with the same operation ID creates one task. MUST NOT assign every task to an AI
 agent, dispatch vehicles or automatically operate dust-suppression hardware.

### FEAT-11: Inspector tasks and findings

Release: M0. Problems: P01, P04, P05. Screens: TASK-01, TASK-02. Epics: E06. Source p. 14.

User: Assigned inspector.

Fields/context: finding, visited_at, note, evidence IDs, TASK version.

Behavior: Save offline intent; sync one accepted finding; no mark-safe action.

Detailed source contract:

FEAT-11: Inspector tasks and findings
 Problem P01/P04/P05. Location TASK-01 list and TASK-02 inspection view. Inspector sees
 assigned, permitted tasks with last refreshed time. Cached tasks may be opened offline after
 preparation. TASK-01 groups overdue/open then completed/submitted tasks without hiding
 blocked work. TASK-02 shows task.kind, case link/facts, landmark, due time and instructions.
 Inspection form fields: finding, visited_at, short note, ready/pending evidence references and
 expected_version. Findings match document 03: visible_dust_observed,
 not_observed_during_visit, unable_to_access, wrong_location or referred. Offline save creates a
 pending command; the task is not server-submitted until accepted. No 'mark safe' option. Not
 observed at visit time does not erase an earlier event. Unable to access requires a reason and
 does not automatically approve closure. Acceptance: visit evidence survives declared offline
 tests; worker cannot submit to another inspector's task; stale task state is reconciled. MUST
 NOT include attendance, payroll, driver ranking, route optimization or continuous worker GPS
 tracking.

### FEAT-12: Mitigation task and proof

Release: M0. Problems: P04, P05. Screens: CASE-01, TASK-02. Epics: E06, E04. Source p. 14.

User: Reviewer creates; assigned actor executes.

Fields/context: action_type, assignee, due_at, instructions; occurred_at, evidence, versions.

Behavior: Create distinct mitigation task; record proof then request review.

Detailed source contract:

FEAT-12: Mitigation task and action proof
 Problem P04/P05. Exact split: reviewer creates an approved mitigation task in CASE-01 after
 inspection; assigned contractor/inspector records proof in TASK-02 when task.kind='mitigation'.
 Reuse task shell, not inspection finding fields. Create-task fields: assignee_id, action_type from
 approved allowlist, due_at, instructions and expected_version for the case. Action-proof fields:
 action_type, occurred_at, note, evidence_media_ids and expected_version for the task.
 Illustrative action types: road_cleaning_recorded, suppression_activity_recorded,
 monitoring_requested, referral_recorded. Site owner must approve actionable categories before
 real use; the app does not choose water volumes or engineering controls autonomously. Action
 evidence links to the same case with role-appropriate upload permissions. Section 16 explicitly
 defines the missing create-mitigation-task route and generalizes media purpose; do not
 repurpose an inspection submission as an undocumented workaround. After proof is accepted,
 the actor requests closure review through the existing closure-request command. If proof is
 required and media is still pending, keep the request blocked with the reason. A documented
 exception can be sent for reviewer consideration; it cannot approve itself. Acceptance:
 contractor receives only their permitted task facts; after-evidence appears in CASE-01; the case
 stays unclosed until independent review. MUST NOT let a completion checkbox imply measured
 pollution reduction.

### FEAT-13: Independent closure and reopen

Release: M0. Problems: P05, P06, P10. Screens: CASE-01, FIELD-03. Epics: E06. Source p. 15.

User: Independent authorized reviewer.

Fields/context: approve/request_rework, reason, CASE version, proof readiness.

Behavior: Review evidence/exception; preserve closure when reopened.

Detailed source contract:

FEAT-13: Independent closure decision and reopen
 Problem P05/P06/P10. Location CASE-01 closure panel; summary propagates to FIELD-03. User
 authorized reviewer who did not submit the proof being approved. MUST show relevant
 finding/action, visit/action times, proof readiness, exceptions and prior events. Decision fields:
 approve or request_rework, reason and expected_version. Approve transitions the case to
 closed with a specific disposition, not 'environment safe'. Rework returns it to the appropriate
 pending task workflow with reason. Reopen creates a new event and preserves the earlier
 closure. For an inspected non-mitigation disposition, such as referral or not-observed-at-visit,
 closure still needs a truthful reason and reviewer decision. Do not demand a fictional
 after-photo of mitigation that never happened. A blocked/inaccessible visit is not an automatic
 closure. Acceptance: same actor cannot approve their own proof even if holding several roles;
 stale decision is rejected; resident sees permitted outcome after refresh. MUST NOT enable bulk
 closure, silent deletion of uncomfortable evidence or automatic AI approval.

### FEAT-14: History, scope and concurrency

Release: M0. Problems: P05, P07, P10. Screens: CASE-01. Epics: E01, E03, E04, E05, E06, E09. Source p. 15.

User: All protected operations.

Fields/context: Actor, server time, state/version, stable operation IDs.

Behavior: Check permission on every server operation; reject stale and own-proof approval.

Detailed source contract:

FEAT-14: Timeline, access and concurrent-edit integrity
 Problem P05/P07/P10. Location all protected routes; visible timeline in CASE-01. This is required
 behavior, not a decorative audit page. MUST record accepted review, assignment, finding,
 action, closure and reopen with actor, server time and relevant version. Verify scope on every
 read/mutation/download/export; a hidden navigation item is not an authorization control.
 Mutations use stable operation IDs and expected versions where relevant; conflicts preserve the
 local user's unsent intent. Operational timeline excludes raw passwords, tokens and
 unnecessary reporter contact. Separate privileged security logs from resident-readable events.
 No generic 'edit history' action that rewrites old events. Demo uses distinct seeded actors so
 closure separation can be demonstrated. Acceptance: wrong-tenant direct URL/API request fails;
 duplicate retry does not duplicate logical records/events; two reviewers cannot silently
 overwrite accepted decisions. MUST NOT call this a court-certified immutable evidence system
 or blockchain.

### FEAT-15: Explainable rule priority

Release: M1. Problems: P03, P09. Screens: REVIEW-01, CASE-01. Epics: E07. Source p. 15.

User: Reviewer.

Fields/context: Versioned 30V+25N+20R+15A+10C, unknown interval, as-of and sources.

Behavior: Default off; enable reasons/overrides only after M0.

Detailed source contract:

FEAT-15: Explainable rule-based priority
 Problem P03/P09. M1. Location REVIEW-01 band/reasons and CASE-01 priority explanation. If
 off, use the honest M0 queue order; do not leave dummy scores. Use the versioned heuristic
 from documents 01/03: P=30V+25N+20R+15A+10C, with missing inputs as unknown
 intervals/needs-review. Show why a case is prioritized, rule version and calculation time. This is
 inspection order, not a probability of harm or a pollutant reading. Sensitive-place sources and
 location quality must be known before a precise proximity term is shown. Acceptance: equal
 inputs yield repeatable result; missing sensor data does not imply safety; reviewer override
 keeps a reason and source score history. Do not invent a live data feed to populate the score for
 judging.

### FEAT-16: Candidate related observations

Release: M1. Problems: P02, P03, P10. Screens: CASE-01. Epics: E17. Source p. 16.

User: Reviewer.

Fields/context: Scope, usable location, 250m/24h window, link reason.

Behavior: Default off; retain observations; no automatic chains.

Detailed source contract:

FEAT-16: Candidate related observations
 Problem P02/P03/P10. M1. Location CASE-01 'Related observations'. Candidate query uses
 authorized site, usable location, proposed 250m radius and 24h observation window.
 Parameters are design hypotheses, not plume boundaries. Reviewer may link reports to a case
 with reason. Retain every source report and its own receipt; do not auto-delete 'duplicates'. Cap
 repeated contributions for priority logic without hiding evidence. Same image hash suggests
 exact byte reuse, not fraud or an independent witness. Acceptance: no cross-tenant leakage, no
 silent merging, no chain of nearby reports automatically declared one proven source. Use
 existing review/link semantics; if the link behavior is not implemented, omit the panel.

### FEAT-17: Observation map

Release: M1. Problems: P02, P03, P09. Screens: MAP-01, CASE-01. Epics: E10. Source p. 16.

User: Scoped reviewer.

Fields/context: Window, refresh, uncertainty, observation-only legend.

Behavior: Default off; tiles fail to usable list/landmark.

Detailed source contract:

FEAT-17: Observation map
 Problem P02/P03/P09. M1. Location MAP-01 and optional small context view in CASE-01.
 Reviewer-only, scoped by site/time. Map displays reported observation groups and location
 uncertainty with a linked case list. Required legend: 'Reported observations; not a measured
 pollution surface'. Filter window and last refresh remain visible. No red AQI heatmap inferred
 from complaint count; no public pins on residents' homes. Acceptance: tile failure leaves the
 queue and intake functional; no unlicensed offline bulk tile download; empty results say 'No
 reports in this view', not 'No pollution'. A static demo fixture map must be labelled synthetic
 rather than live.

### FEAT-18: Optional visual-cue assistance

Release: M1. Problems: P03, P09. Screens: CASE-01. Epics: E10. Source p. 16.

User: Reviewer.

Fields/context: disabled/pending/completed/unassessable/unavailable, model version.

Behavior: Default off; show secondary real result or unavailable.

Detailed source contract:

FEAT-18: Optional visual-cue assistance
 Problem P03/P09. M1 and default disabled. Location secondary collapsible panel inside CASE-01
 only. There is no standalone AI chat page or AI-first home. Show accepted-image processing
 state and versioned suggestion such as 'truck-like object present' only when an actual model
 ran. Distinguish pending, unavailable, unassessable and completed. Human review remains
 required and every core operation works without AI. A generic truck detector cannot establish
 ore cargo, mine ownership or emission mass. Acceptance: missing model yields unavailable, not
 a fake result; synthetic sample output is labelled an illustrative fixture if used for explanation;
 no AQI, concentration, diagnosis, legal violation or auto-closure is emitted. Do not call a
 language-model API merely to satisfy an 'AI' label.

### FEAT-19: English and reviewed Odia

Release: M0 / P1. Problems: P08. Screens: PUB-03, FIELD-01, SYNC-01. Epics: E02, E12, E13, E14. Source p. 17.

User: All users.

Fields/context: Stable translation keys, preferred language, tested fallback.

Behavior: English M0; reviewed Odia P1; switching preserves input.

Detailed source contract:

FEAT-19: Language and assisted-use support
 Problem P08. M0 English; P1 reviewed Odia. Location shared language control and cached
 PUB-03. Use stable translation keys rather than translating stored source evidence
 automatically. MUST provide understandable English labels/errors in demo. Odia support
 requires a fluent check of primary reporting, status, error and help strings plus
 font/layout/offline checks before field claims. Remember preferred language locally. Permission
 and sync messages are translated along with button labels; otherwise the user still cannot
 recover. Acceptance: language change does not erase form input or resubmit a report.
 Unknown translation falls back visibly to tested English rather than blank labels. Voice notes,
 speech recognition and automatic translation of complaints are excluded from M0.

### FEAT-20: Private evidence exports

Release: P1. Problems: P05, P07. Screens: EXPORT-01. Epics: E08. Source p. 17.

User: Explicit export-granted reviewer.

Fields/context: Site/date/state filters, CSV, redaction, private audited expiry.

Behavior: Generate real private job; recheck generation and download access.

Detailed source contract:

FEAT-20: Private evidence exports
 Problem P05/P07. P1. Location EXPORT-01 and permitted case print/download action only after
 real export support exists. Fields: authorized site, received date range, allowed case states and
 format CSV initially. Export excludes reporter identity by default, includes limitations and
 appropriate timestamps, and escapes spreadsheet formula-leading values. Job is private,
 audited and expires; permissions are rechecked at generation/download. Acceptance: another
 actor cannot download by changing export ID; pending/error states are honest; no raw public
 storage URLs. A button returning static sample CSV is not a completed live export feature.

### FEAT-21: Access and approved configuration

Release: P1. Problems: P04, P07. Screens: ACCESS-01, SETTINGS-01. Epics: E15. Source p. 17.

User: Tenant admin and approving site owner.

Fields/context: Invites, roles/sites, revocation, approved category/action settings.

Behavior: Audited/versioned changes through separately specified P1 APIs.

Detailed source contract:

FEAT-21: Access and approved configuration
 Problem P04/P07. P1. Location ACCESS-01 and SETTINGS-01. Tenant admin manages
 invitations, role/site membership and revocation; site owner approves categories, action types
 and response settings. M0 uses seeded configuration. P1 writes must be audited and versioned.
 A revoked online identity cannot mutate new server data; already cached data on a
 disconnected phone follows device policy and cannot be instantly recalled. Do not imply a
 universal remote-wipe guarantee. Acceptance: site scope cannot be widened by a
 caller-supplied role; category changes do not invalidate unsynced old-client input without a
 compatibility path. Security admin cannot silently become proof approver.

### FEAT-22: Minimal public explanation

Release: M1. Problems: P08, P09. Screens: PUB-01. Epics: E16. Source p. 17.

User: Visitor or invited user.

Fields/context: Purpose, users, workflow, limitations, sign-in/help/privacy.

Behavior: Default off; no invented live claims or broken links.

Detailed source contract:

FEAT-22: Minimal public explanation
 Problem P08/P09. M1. Location PUB-01. Exact sections: one-sentence purpose, who uses it,
 report -> review -> action workflow, limitations, Sign in, Help and Privacy. Use the SHIELD
 identity from document 02. MUST NOT include fabricated partners, government
 emblems/endorsement, accuracy percentages, live village health statistics, testimonials, pricing
 checkout, a fake funding request form or claims that the product is production-certified. If a
 contact channel is shown, it must be one the project actually operates. Acceptance: all links
 work; the page does not block app access or require promotional onboarding. If M0 is
 unfinished, skip this page and let / route to login/help rather than building a marketing website.

## Six API contract extensions

API-E01..API-E06 are dashboard identifiers for document 05 Extensions E01..E06. They are deliberately namespaced to avoid confusion with the existing delivery epic IDs E01..E06. All are M0 contract additions, not implemented endpoints.

### API-E01: Credential verification

`POST /api/v1/session/login`

Request: identifier, password

Response: Safe actor summary and secure HttpOnly session; GET /session resolves membership

Authority: Invited accounts; generic 401, rate limits, CSRF/Origin policy; no persistent tokens

Version ownership: No domain version

Acceptance: Bad credentials reveal no account detail; changing role never changes authority.

Epics: E01, E13. Source p. 22.

### API-E02: Own report lookup

`GET /api/v1/reports?mine=true&client_report_id=:uuid&cursor=:cursor`

Request: Optional client_report_id/cursor; authenticated own scope

Response: Bounded own reports, canonical/client IDs, media and allowed disposition

Authority: Server-derived actor; owner_id cannot widen access

Version ownership: Read only

Acceptance: Two reporters cannot enumerate each other; local ID resolves to same server receipt.

Epics: E03, E14. Source p. 22.

### API-E03: Task detail

`GET /api/v1/tasks/{task_id}`

Request: Permitted task ID

Response: kind/status/version, site/due/instructions and minimal case_id/case_version/primary_report_id

Authority: Assigned/scoped staff only; no reporter contact or unrelated cases

Version ownership: Returns TASK and CASE versions

Acceptance: Changing task ID denies unrelated work without revealing private facts.

Epics: E05, E06. Source p. 22.

### API-E04: Create mitigation task

`POST /api/v1/cases/{case_id}/mitigation-tasks`

Request: CASE expected_version, assignee_id, action_type, due_at, instructions; Idempotency-Key

Response: One distinct mitigation task, event, mitigation_pending, incremented case version

Authority: Reviewer; eligible inspected case; active scoped assignee; approved action allowlist

Version ownership: Consumes CASE; returns CASE and TASK

Acceptance: Replay gives same task; wrong kind/scope rejected; stale state returns 409.

Epics: E06. Source p. 22.

### API-E05: Inspection/action media purpose

`POST /api/v1/reports/{report_id}/media`

Request: purpose: source | inspection_evidence | action_evidence; task_id for proof

Response: Existing reserve/upload/complete; private quarantined then ready/rejected media

Authority: Match task.kind, case/site and permitted uploader; another owner’s source report does not block legitimate assigned proof

Version ownership: Media state is separate

Acceptance: Reporter cannot upload arbitrary proof; pending/rejected proof cannot appear ready.

Epics: E04, E06. Source p. 23.

### API-E06: Result versions and sequential proof

`POST /api/v1/tasks/{id}/inspections or /actions; then /cases/{id}/closure-requests`

Request: Separate stable operation IDs; TASK version for result, CASE version for closure

Response: Committed result ID, task_version and affected case_version; then review request

Authority: Assignment/task scope and current state independently enforced for both commands

Version ownership: Result uses TASK; closure uses CASE

Acceptance: If result succeeds and closure request fails, retry only closure; never duplicate accepted action.

Epics: E06, E03. Source p. 23.

## Required acceptance journeys

- [ ] AC-01 Offline source: Prepared reporter saves in airplane mode then reopens. Required: One intact local receipt, no server-received claim. Epics: E02, E14. Source p. 23.
- [ ] AC-02 Reconnect replay: Same command sent three times, including lost response. Required: Same report/case IDs and one initial event. Epics: E03. Source p. 23.
- [ ] AC-03 Partial media: Metadata accepted, photo transfer interrupted. Required: Own receipt and queue show pending photo; report remains usable. Epics: E04, E14. Source p. 23.
- [ ] AC-04 Scoped review: Open allowed queue and wrong-site direct URL. Required: Authorized scope visible; wrong scope denied server-side. Epics: E01, E05. Source p. 23.
- [ ] AC-05 Assignment: Reviewer accepts and assigns permitted inspector with due time. Required: One own-list task and consistent case/event. Epics: E05, E06. Source p. 24.
- [ ] AC-06 Finding: Assigned inspector saves offline result then reconnects. Required: One accepted finding, no safe-air label. Epics: E06. Source p. 24.
- [ ] AC-07 Mitigation: Reviewer creates mitigation task; actor uploads proof and requests review. Required: Matching task kind, ready evidence and pending independent closure review. Epics: E04, E06. Source p. 24.
- [ ] AC-08 Closure independence: Proof author attempts approval, then a separate reviewer decides. Required: Own-proof approval denied; independent disposition visible to reporter. Epics: E06, E14. Source p. 24.
- [ ] AC-09 Stale edit: Two reviewers mutate from the same expected version. Required: One wins, one conflicts, neither silently overwrites. Epics: E03, E05, E06. Source p. 24.
- [ ] AC-10 Permission and quotas: Deny GPS/camera or fail local storage. Required: Safe fallback or truthful cannot-save, no false success. Epics: E02, E14. Source p. 24.
- [ ] AC-11 Optional AI/map off: Disable every optional flag. Required: AC-01..AC-09 still complete through list/landmark/manual review. Epics: E09. Source p. 24.
- [ ] AC-12 No real sponsor: Only a synthetic demonstration exists. Required: Fixtures visibly labelled; no invented government/mine response. Epics: E09, E13. Source p. 24.

## State and permission rules

- Delivery: draft, queued, sending, received, blocked. Received requires committed server acknowledgment.
- Media: reserved, uploading, quarantined, ready, rejected, expired. Readiness is independent of report receipt and case status.
- Case: received, under_review, needs_information, assigned, inspected, mitigation_pending, closure_review, closed, unsupported, duplicate_linked. Keep existing enums; hide disabled needs-information/duplicate commands in M0.
- Task: assigned, in_progress, submitted, accepted, blocked, rework; kind inspection or mitigation. Task kind selects the form; CASE and TASK versions are distinct.
- AI: disabled, pending, completed, unassessable, unavailable. Optional, advisory and unable to approve any case.

Keep source facts immutable; clarification is a note in M0, not coordinate replacement. Only assigned/scoped users access task facts. A security admin receives no automatic operational or identity-export grant. First online preparation is required; console final mutations remain online. Interrupted proof submission retries only its unfinished command. Source photos are optional; proof readiness follows disposition policy, including reviewed exceptions and truthful non-mitigation outcomes.

## Open issues and release risks

Event prebuild/AI rules, response sponsor, approved location data, target device matrix, fluent Odia review and actual team availability remain external decisions. P1 reply/contact, corrected location and configuration APIs must be specified before enabling those controls. The document does not settle their full schemas. No native app, sensor system, chatbot, public intake or production-readiness claim is authorized by this planning update.

## Progress compatibility

Keep original status intentions and eight unchanged release gates. Archive v1 acceptance checks because requirements changed; new/revised criteria and AC journeys start unchecked.
The original plan is retained in baseline-v1.json; legacy browser progress is retained inside the v2 export, not silently relabelled as proof of new requirements.
