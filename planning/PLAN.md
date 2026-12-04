# SHIELD delivery plan

Planning baseline: 4 December 2026. Hackathon: 12–13 December 2026.

Offline dust reporting and accountable response in the Joda–Barbil belt.

Reports guide inspection. Photos do not establish AQI, legal violations or health outcomes.

## Readout and decisions

All five supplied PDFs were read in full (137 pages total), including their shared reference registers. The dashboard is a planning artifact; no SHIELD product functionality has been implemented or tested by this planning task. All epics initially remain planned. Source claims are summarized as supplied, not independently revalidated.

Document 05 controls feature placement, exact routes and release inclusion; document 03 controls existing API/data semantics plus document 05’s six explicit additions; document 04 controls reliability refinements; document 02 controls visual/field UX. See SPEC05_ANALYSIS.md for detailed feature contracts and a before/after reconciliation. Where they differ: use eight preparation days (4–11 December), the companion’s role allocation, bounded scoped full refresh for demo sync, serialized committed revisions for later incremental sync, and lease-token-guarded worker publication.

## Capacity and delivery strategy

Assumption: 5 people × 4 focused hours/day × 8 preparation days = 160 gross hours. Reserve 40% (64 hours) for learning, integration and debugging. Available focused capacity is 96 hours. Revised mandatory demand is 110 hours across nine core epics: a 14-hour gap requiring more confirmed capacity or an explicitly smaller demonstration. No M1 hours are committed. Estimates below are proposed person-hours, not measured effort or commitments. Pair time counts both people. There is no spare stretch-feature budget; de-scope if actual availability is lower.

Required dependencies: E01 → E13 shell; E01/E02 → E03 → E04 → E05 → E06; E02/E03/E13 → E14 own receipts; all required slices → E09. E07 priority/E17 related links are M1; E08 exports is P1. Draft UI and contracts can overlap, but dependent epics cannot be accepted until upstream checks pass. E09 formal acceptance occurs on 10–11 December; D tests every slice throughout.

4 December: confirm rules and availability; finish foundation. 5–6: online report, offline persistence and replay. 6–7: private media and assignment. 8–9: inspection, independent closure and own disposition. Priority/links are optional; exports is pilot-only. 10–11: failure fixes, restore, feature freeze and rehearsal. 12–13: permitted event implementation/integration and judging. Dates are tentative and depend on confirmed event rules.

If prebuild is prohibited, use preparation for learning/design only and build report → review → closure during the official event. If offline persistence is unstable by 8 December, switch intake to ODK Collect and label the batch-import adapter. Remove optional AI → map → related observations → custom priority → public explanation first. WhatsApp, exports and reviewed Odia are outside mandatory M0. Never cut durable saves, honest receipts, scoped access or closure history.

## Build now: The accountable response loop

- One responsive frontend: invited field PWA + desktop review console
- Static privacy, cached help and server-resolved role routes
- Safe optional-photo report with location or landmark
- Durable local save, same-ID foreground sync and private media
- Own receipts, interrupted-work recovery and separate state labels
- Deterministic needs-review/time/ID queue; human review and named tasks
- Inspection, distinct mitigation work and independent reviewed closure
- Tested English; AC-01..AC-12 on the declared environment

## Stretch: Only after the core is proven

- Default off: rule priority, related observations, map, visual-cue AI, public explanation
- Only after every applicable M0 acceptance path passes
- No committed M1 hours; optional controls disappear when not implemented

## Pilot: Validate before real-world use

- Named response owner, consent and reporter-identity governance
- Interviews, supervised corridor and actual operational baselines
- MFA, managed identity, recovery, retention and shared-device policy
- Ordered incremental feed, off-host recovery and burst measurements
- Locally evaluated dust cues or sensor context only if useful
- Private CSV/print exports; reviewed Odia help/status/error flows
- Access/settings administration through separately specified audited APIs
- Needs-information only with a reachable reply process; audited location correction

## Exclude: Keep out of this release

- Photo-based AQI, disease prediction, legal guilt or source attribution
- Public unmoderated allegation feed or bulk closure
- WhatsApp plus native apps alongside the first PWA
- Aadhaar, continuous worker tracking or face recognition
- Autonomous pumps/vehicles, drone fleet or custom sensor hardware
- Go/Rust rewrite, Kafka, Kubernetes, vector DB or runtime agents
- Hand-built trees, route optimization, CRDT approval or general workflow engine
- Public signup or anonymous M0 intake; offline final reviewer approval
- Standalone AI chat, payments, ERP attendance/payroll or a generic product KPI home

## Document 05 detailed analysis

[Read the feature-by-feature analysis](SPEC05_ANALYSIS.md). It covers 22 features, 17 canonical screen/route entries, six API extensions, 12 acceptance journeys and scope changes. Document instructions were reviewed as planning material, not executed as a request to implement the operational product.

## Epic backlog

### E01: Foundation & access

Phase: Build now. Proposed owner: B + C. Estimate: 12 person-hours. Dependencies: none.

One runnable skeleton with real site-scoped identities and an agreed domain contract.

Release: M0. Canonical features: FEAT-01, FEAT-14. Screens: AUTH-01, NAV-01, CASE-01.

Stories:

- E01-S1: Create React/TypeScript PWA, FastAPI, PostgreSQL/PostGIS and Compose skeleton; pin tested versions.
- E01-S2: Add migrations for tenant/site/user/membership, report/case/events, task, media, jobs and replay records.
- E01-S3: Seed five fictional role accounts and two fictional sites; use secure sessions and server-side policy checks.
- E01-S4: Agree API types, separate case/sync/media states, UTC timestamps and global lock order.
- E01-S5: Specify API-E01 POST /session/login with invited credential verification and GET /session role/site resolution; never trust a role selector.

Acceptance:

- [ ] Every member can run the skeleton and create/read one online report.
- [ ] Wrong-tenant, wrong-site and other-reporter reads are denied, including media.
- [ ] Domain writes and audit events share a transaction; tenant-owned links cannot cross scope.
- [ ] No-membership login shows Access not configured; admin role alone cannot approve proof or read operational data.

Sources: Document 3, p. 3, Architecture decision; Document 3, p. 25, Authentication and authorization model; Document 4, p. 18, Backend request pipeline; Document 5, p. 5, Roles and default navigation; Document 5, p. 22, Extension E01: credential verification

### E02: Field intake & durable drafts

Phase: Build now. Proposed owner: A + D. Estimate: 14 person-hours. Dependencies: E01.

A safe, low-effort report survives a supported phone restart without connectivity.

Release: M0. Canonical features: FEAT-02, FEAT-03, FEAT-04, FEAT-06, FEAT-19. Screens: FIELD-01, PUB-03, PUB-02, FIELD-03, SYNC-01.

Stories:

- E02-S1: Build report home, optional photo, category, GPS or landmark, note and local receipt.
- E02-S2: Commit draft, photo blob references and outbox operation in one IndexedDB transaction.
- E02-S3: Cache shell/config; show offline readiness only after preparation; handle quota failure.
- E02-S4: Use stable translation keys and tested English labels/errors, 48px labelled controls, safe-capture copy and permission fallbacks. Reviewed Odia is a P1 gate; include it early only after fluent review.
- E02-S5: Keep the three reporting stages on FIELD-01; category default dust_event, editable observation time, note ≤2,000 characters, optional ≤3 JPEG/PNG files, and location or nonempty landmark.

Acceptance:

- [ ] Airplane save → close browser → reopen preserves photo, location and note on a named Android phone.
- [ ] No success receipt appears before the local transaction commits; quota failure preserves entered text.
- [ ] GPS/camera denial still permits landmark/text reporting; local receipt says not received yet.
- [ ] Blank landmark plus absent usable coordinates fails inline; opening cached Help preserves the draft.

Sources: Document 1, p. 9, FR01; Document 2, p. 8, Reporter workflow:; Document 2, p. 9, Offline UX is a state model; Document 4, p. 14, Offline sync, ordered logs; Document 5, p. 11, FEAT-03: Structured report with safe photo option; Document 5, p. 17, FEAT-19: Language and assisted-use support

### E03: Retry-safe ingestion & sync

Phase: Build now. Proposed owner: B + A. Estimate: 18 person-hours. Dependencies: E01, E02.

Reconnect sends one logical report with truthful metadata and attachment receipts.

Release: M0. Canonical features: FEAT-04, FEAT-05, FEAT-14. Screens: FIELD-01, SYNC-01, FIELD-02, FIELD-03, CASE-01.

Stories:

- E03-S1: Generate stable client_report_id and operation_id; permanently enforce report uniqueness.
- E03-S2: Atomically persist report, initial case/event, replay response and pending work.
- E03-S3: Implement foreground Sync now/reconnect, bounded backoff, per-operation results and dependency order.
- E03-S4: Preserve queue on expired login/conflict; use bounded scoped full refresh after push for the demo.
- E03-S5: Specify API-E02 bounded own-report lookup by authenticated actor and optional client_report_id; merge server receipts with local records without duplicating a row.

Acceptance:

- [ ] Drop response after commit and replay three times: same report/case IDs and one initial event, even after API restart.
- [ ] Same operation key with changed payload returns 409; stale mutation preserves local intent.
- [ ] 401 pauses for sign-in; 403 stops automatic retry; pending media is never shown as received.
- [ ] Owner query/body changes cannot widen own-report lookup; reconnect preserves the stable local receipt URL.

Sources: Document 1, p. 9, FR04; Document 3, p. 9, Core API conventions; Document 4, p. 13, Idempotency: one logical; Document 4, p. 14, Offline sync, ordered logs; Document 5, p. 22, Extension E02: own report lookup; Document 5, p. 11, FEAT-04: Local durable save

### E04: Private evidence & durable worker

Phase: Build now. Proposed owner: C + B. Estimate: 14 person-hours. Dependencies: E01, E03.

Evidence stays private and its processing state remains visible through retries and crashes.

Release: M0. Canonical features: FEAT-04, FEAT-08, FEAT-12, FEAT-14. Screens: FIELD-01, SYNC-01, CASE-01, TASK-02.

Stories:

- E04-S1: Reserve/upload/complete media separately; quarantine private bytes and validate actual file type, size and pixel limits.
- E04-S2: Publish ready derivatives or visible rejection without deleting the report; retain provenance and hashes.
- E04-S3: Run a PostgreSQL worker with dedupe keys, retry limits, lease tokens and guarded finalization.
- E04-S4: Use attempt-specific temporary objects; issue fresh scoped short-lived URLs and clean orphan uploads.
- E04-S5: Specify API-E05 media purposes source / inspection_evidence / action_evidence with task_id, matching task kind, case/site and permitted uploader.

Acceptance:

- [ ] Received metadata with pending/rejected photo remains reviewable and visibly incomplete.
- [ ] Wrong-scope download is denied; invalid/corrupt/oversized image is rejected safely.
- [ ] After lease expiry and reclaim, the old worker cannot publish DB state or overwrite selected evidence.
- [ ] An assigned contractor can upload authorized action proof even when another actor owns the source report; a reporter cannot attach proof to another task.

Sources: Document 3, p. 13, Reserve, upload and finalize media; Document 4, p. 15, Durable queue, leases; Document 4, p. 16, Relational modeling, normalization; Document 5, p. 23, Extension E05: inspection/action media purpose

### E05: Review queue & assignment

Phase: Build now. Proposed owner: B + A. Estimate: 10 person-hours. Dependencies: E03, E04.

A reviewer can inspect evidence and assign a named, authorized inspector with a due time.

Release: M0. Canonical features: FEAT-07, FEAT-08, FEAT-09, FEAT-10, FEAT-14. Screens: REVIEW-01, CASE-01, TASK-01.

Stories:

- E05-S1: Build bounded REVIEW-01 queue: needs-review first, then received_at/id; real case-state/received-date filters and a site switch only for multiple memberships.
- E05-S2: Build evidence/detail timeline with original access, media status and next action.
- E05-S3: Support accept_for_inspection or unsupported with a required reason; clarify poor location through notes without rewriting source coordinates. Keep needs-information/replies in P1; related observations require optional E17.
- E05-S4: Create inspection task with permitted assignee, due time and expected_version checks.
- E05-S5: Specify API-E03 scoped task detail with task.kind/status/version, due time and minimal case_id/case_version/primary_report_id facts.

Acceptance:

- [ ] Reviewer can review → assign; only the permitted inspector sees the task.
- [ ] Two version-matched concurrent assignments produce one winner and one 409.
- [ ] M0 queue stays usable with every optional flag off; no duplicate-linking, needs-information or dummy-priority control is required.
- [ ] With all M1 flags disabled, queue contains no dummy priority or linking controls. Reviewer mutations require connectivity; cached console is read-only.

Sources: Document 1, p. 9, FR05; Document 2, p. 10, Reviewer workflow and desktop screen; Document 3, p. 14, Review and assignment; Document 5, p. 12, FEAT-07: Scoped review queue; Document 5, p. 13, FEAT-09: Human review and location clarification; Document 5, p. 22, Extension E03: task detail

### E06: Inspection, action & reviewed closure

Phase: Build now. Proposed owner: B + C. Estimate: 16 person-hours. Dependencies: E05.

Every disposition has evidence, an accountable owner and a preserved history.

Release: M0. Canonical features: FEAT-11, FEAT-12, FEAT-13, FEAT-14. Screens: TASK-01, TASK-02, CASE-01, FIELD-03.

Stories:

- E06-S1: Build own-task list and inspection form with finding, visit time, note and appropriate evidence.
- E06-S2: Use separate inspection and mitigation tasks with locally approved action types.
- E06-S3: Implement closure request, evidence or reviewed exception, independent approval, rework and reopen.
- E06-S4: Return understandable own-report disposition without exposing staff contacts or other reporters.
- E06-S5: Specify API-E04 reviewer-only mitigation-task creation using CASE expected_version; atomically create a distinct mitigation task/event and increment case version.
- E06-S6: Specify API-E06: inspections/actions consume TASK expected_version and return task_version plus affected case_version; assignment/mitigation/closure consume CASE version.
- E06-S7: Submit proof through separate stable action-result and closure-request operations. If only the latter fails, show Action recorded; review request pending and retry that step alone.

Acceptance:

- [ ] Run assigned → inspected → mitigation_pending → closure_review → closed with ready evidence.
- [ ] Contractor/author cannot approve their own proof; illegal/stale transitions are rejected.
- [ ] Not observed is a timed finding, not a safe-air claim; reopen preserves earlier closure events.
- [ ] Task result plus failed closure-request retries never create a duplicate action; pending proof cannot be treated as ready.
- [ ] Non-mitigation referral/not-observed closure uses a truthful reason and independent review without fictional after-evidence. Multi-role actors still cannot approve their own proof.

Sources: Document 1, p. 9, FR07; Document 2, p. 10, Inspector and mitigation workflow; Document 3, p. 16, Case and task transition contract; Document 4, p. 21, Finite state machines; Document 5, p. 14, FEAT-12: Mitigation task and action proof; Document 5, p. 15, FEAT-13: Independent closure decision and reopen; Document 5, p. 22, Extension E04: create mitigation task; Document 5, p. 23, Extension E06: result versions

### E07: Explainable inspection priority

Phase: Stretch. Proposed owner: B + E. Estimate: not allocated. Dependencies: E09.

Reviewers understand why a case is ahead in the queue, including missing information.

Release: M1. Canonical features: FEAT-15. Screens: REVIEW-01, CASE-01.

Stories:

- E07-S1: Implement versioned 30V + 25N + 20R + 15A + 10C rule with source/quality flags and as-of time.
- E07-S2: Keep unknowns as score intervals; show Needs review until relevance and location are usable.
- E07-S3: Consume approved candidate context from E17 when enabled; retain source provenance and capped independent contributions. Without related data, keep relevant terms unknown.
- E07-S4: Order by band, overdue state, received time and ID; record reviewer overrides with reasons.

Acceptance:

- [ ] The PRD worked example produces 71; missing sensitive-place data remains unknown.
- [ ] A–B–C chained neighbors do not automatically merge into one incident; reports remain distinct.
- [ ] No score or report density is labelled AQI, harm probability or proof of a violation.
- [ ] Default priority_rules flag is false. Turning it off removes score columns and uses M0 queue ordering.

Sources: Document 1, p. 10, Lifecycle, priority and responsible action; Document 3, p. 20, Spatial grouping and priority; Document 4, p. 22, Sorting, ranking, top-K; Document 5, p. 15, FEAT-15: Explainable rule-based priority

### E08: Evidence summary & export

Phase: Pilot. Proposed owner: E + B. Estimate: not allocated. Dependencies: E09, E11.

An authorized reviewer can take away a useful, privacy-safe action record.

Release: P1. Canonical features: FEAT-20. Screens: EXPORT-01.

Stories:

- E08-S1: Export scoped CSV and a browser-printable case summary with timeline, outcome, provenance and limitations.
- E08-S2: Exclude reporter identity by default, escape formula-leading cells and separately authorize export.
- E08-S3: Recheck access at generation/download, audit export and expire stored download links.

Acceptance:

- [ ] CSV/printed summary matches the case trail and labels fixtures plus measurement limitations.
- [ ] Formula-leading notes are escaped; reporter identity is absent by default.
- [ ] Revoked/wrong-scope users cannot generate or download exports.
- [ ] EXPORT-01 and print/download actions are absent from M0 navigation; static sample downloads are not live export completion.

Sources: Document 1, p. 9, FR12; Document 3, p. 15, Export and hotspot contracts; Document 5, p. 17, FEAT-20: Private evidence exports

### E09: Failure testing & demo release

Phase: Build now. Proposed owner: D + E. Estimate: 12 person-hours. Dependencies: E01, E02, E03, E04, E05, E06, E13, E14.

A repeatable physical-phone demonstration proves the core loop and states its limits.

Release: M0. Canonical features: FEAT-14. Screens: CASE-01.

Stories:

- E09-S1: Run replay, quota, restart, wrong-account, stale-version, self-approval, upload and AI-off checks.
- E09-S2: Exercise staging restore of database and referenced media; record failures and environment.
- E09-S3: Check 360px phone flow, desktop queue, keyboard/zoom, tested English, no dead navigation and all separate delivery/media/task/case states. Reviewed Odia remains P1.
- E09-S4: Freeze features, seed 100 labelled cases, exercise 20 offline submissions, rehearse and record actual behavior.
- E09-S5: Run AC-01..AC-12 on the declared environment, including all optional flags off; record environment, result and evidence without claiming universal reliability.

Acceptance:

- [ ] Full offline report-to-disposition loop works twice on a physical Android phone.
- [ ] Access, replay, invalid transition and pending-attachment checks pass with recorded evidence.
- [ ] Fallback video matches real behavior; all five members can explain one complete report journey.
- [ ] All applicable AC-01..AC-12 paths pass; missing sponsor means synthetic demo labels, not invented live response.

Sources: Document 1, p. 15, Hackathon acceptance and judging script; Document 3, p. 28, Deployment, observability and release; Document 4, p. 27, Testing, observability and invariants; Document 5, p. 23, 17. Exact acceptance journeys; Document 5, p. 24, AC-08 Closure; Document 5, p. 26, 20. Build order and scope cuts

### E10: Optional map & visual cues

Phase: Stretch. Proposed owner: A + C. Estimate: not allocated. Dependencies: E09.

Add spatial context or CPU image suggestions only after core acceptance passes.

Release: M1. Canonical features: FEAT-17, FEAT-18. Screens: MAP-01, CASE-01.

Stories:

- E10-S1: Add a linked secondary map using licensed tiles, approximate locations and location uncertainty.
- E10-S2: Optionally add OpenCV quality checks or a pretrained truck cue behind a feature flag.
- E10-S3: Show model provenance, unavailable/abstention states and Not a concentration measurement.

Acceptance:

- [ ] Turning off AI and tiles leaves the complete core loop usable.
- [ ] No invented dust accuracy, source attribution or offline tile entitlement.
- [ ] MAP-01 and secondary CASE-01 AI panel each have independent default-off flags; no standalone AI route or dead navigation.

Sources: Document 1, p. 8, Scope: build, defer, exclude; Document 3, p. 21, AI module: actual role and boundaries; Document 5, p. 16, FEAT-17: Observation map; Document 5, p. 16, FEAT-18: Optional visual-cue assistance

### E11: Pilot governance & field validation

Phase: Pilot. Proposed owner: E + D. Estimate: not allocated. Dependencies: E09.

A named sponsor and trusted participants agree how real reports will receive a response.

Release: P1. Canonical features: FEAT-09. Screens: CASE-01.

Stories:

- E11-S1: Weeks 1–2: interview 5 officers/EHS staff, 5 residents/workers and 2 budget owners; map existing process.
- E11-S2: Agree corridor, response owner, staffed window, reporter-identity access, consent, retention and grievance process.
- E11-S3: Weeks 3–4: train about 10 participants; baseline intake/review time and response quality.
- E11-S4: Weeks 5–8: operate supervised queue, investigate failures and drop-offs, review costs and funding decision.
- E11-S5: Before enabling needs-information, specify an approved reachable contact/reply workflow; corrected geolocation must be a separate audited record, preserving originals.

Acceptance:

- [ ] No public intake without a named responder, agreed governance and safe reporting process.
- [ ] Report measured baseline/outcomes and actual support cost; do not present proposed targets as results.

Sources: Document 1, p. 16, Eight-week controlled pilot; Document 1, p. 18, Business and operational failure tests; Document 3, p. 26, Privacy, legal readiness; Document 5, p. 13, needs_information decision is P1

### E12: Pilot hardening & model evaluation

Phase: Pilot. Proposed owner: C + D. Estimate: not allocated. Dependencies: E09, E11.

Real-use reliability and any AI claims are earned through device, recovery and field evidence.

Release: P1. Canonical features: FEAT-19. Screens: PUB-03, FIELD-01, SYNC-01.

Stories:

- E12-S1: Add mature identity/MFA, revocation, bounded offline grants, safe shared-device recovery and scoped cache purge.
- E12-S2: Replace full refresh only when needed with serialized per-tenant committed revisions and consistent snapshots.
- E12-S3: Validate device matrix, upload hardening, burst load, off-host backup/restore, monitoring owner and incident runbooks.
- E12-S4: If justified: consented local labelling, grouped held-out evaluation and human-only versus AI-assisted review comparison.
- E12-S5: Review Odia report, status, error and cached Help strings with a fluent reviewer; test fonts/layout/offline and preserve input through language change. Reassess native Android only after measured storage/device/security/peripheral requirements.

Acceptance:

- [ ] Delayed transaction cannot be skipped by sync; pagination handles multi-change revisions and scope changes.
- [ ] Recovery, privacy and security gates pass before supervised real use; targets remain unclaimed until measured.
- [ ] AI stays disabled unless locally evaluated, licensed and useful; no concentration estimation.

Sources: Document 3, p. 28, Deployment, observability and release; Document 4, p. 14, Offline sync, ordered logs; Document 4, p. 15, Durable queue, leases; Document 3, p. 23, AI ER model and evaluation data; Document 5, p. 17, FEAT-19: Language and assisted-use support; Document 5, p. 25, Reconsider Android

### E13: Shared shell, role routes & cached help

Phase: Build now. Proposed owner: A + E. Estimate: 6 person-hours. Dependencies: E01.

One responsive product routes invited users to their permitted field or review workspace.

Release: M0. Canonical features: FEAT-01, FEAT-02, FEAT-19. Screens: AUTH-01, NAV-01, FIELD-01, PUB-03, PUB-02, SYNC-01.

Stories:

- E13-S1: Define AUTH-01 login and NAV-01 server-resolved /app redirect: reporter → report, inspector/contractor → own tasks, reviewer → review queue.
- E13-S2: Build separate field and console shells with shared identity/site/language; keep field bottom navigation to four labelled items.
- E13-S3: Provide PUB-02 privacy and cached PUB-03 help: safe capture, permissions, sync, expired login, local/server distinction and demo-data notice.
- E13-S4: Hide M1/P1/unimplemented product navigation; /dashboard in a product scaffold redirects to the authorized default. The delivery planning dashboard is separate.

Acceptance:

- [ ] URL/role changes grant no authority; a user without membership sees a blocking recovery state.
- [ ] Help/privacy links work offline after preparation without losing entered data; no public signup or anonymous M0 intake.
- [ ] No route resolves to a dead coming-soon page; /app and /console share source IDs and one backend.

Sources: Document 5, p. 3, 1. Product decision: one product, two; Document 5, p. 6, 5. Exact route and screen registry; Document 5, p. 7, 6. Layout and exact feature placement

### E14: Own receipts, status & interruption recovery

Phase: Build now. Proposed owner: A + D. Estimate: 8 person-hours. Dependencies: E02, E03, E13.

A reporter can find local and accepted observations, understand disposition and recover safely.

Release: M0. Canonical features: FEAT-05, FEAT-06, FEAT-19. Screens: FIELD-02, FIELD-03, FIELD-01, SYNC-01, PUB-03.

Stories:

- E14-S1: Build FIELD-02 own list and FIELD-03 detail keyed by client_report_id before canonical IDs exist; bind API-E02 lookup after receipt.
- E14-S2: Show observation time, landmark, distinct delivery/media/case labels, last refresh, resident-readable disposition and next safe action.
- E14-S3: Handle camera/GPS denial, rejected photo, expired login, storage failure, navigation away and logout with unsent records.
- E14-S4: Use single-actor demo device boundaries. Do not expose or transfer a prior actor’s drafts to the next login; reserve shared-device recovery for reviewed pilot policy.

Acceptance:

- [ ] Local receipt opens offline; server receipt time appears only after acknowledgment and another reporter cannot read it.
- [ ] Metadata accepted with pending photo stays visibly incomplete; Closed means reviewed disposition, never air is safe.
- [ ] Every interrupted/blocked condition has a next action and preserves local intent; help and language changes do not erase input.

Sources: Document 5, p. 12, FEAT-05: Own receipts and case disposition; Document 5, p. 12, FEAT-06: Permission denial and interrupted-work recovery; Document 5, p. 20, 15. Required empty, offline, blocked and error

### E15: Pilot access & versioned site configuration

Phase: Pilot. Proposed owner: B + E. Estimate: not allocated. Dependencies: E09, E11.

Authorized admins can manage access and approved operational configuration with a compatibility trail.

Release: P1. Canonical features: FEAT-21. Screens: ACCESS-01, SETTINGS-01.

Stories:

- E15-S1: Specify separately audited P1 invitation, membership, revocation, category/action-type and response-setting APIs before enabling ACCESS-01/SETTINGS-01.
- E15-S2: Bind admin UIs to explicit grants; require separate operational roles for review/closure and identity export.
- E15-S3: Version configuration, preserve old-client queued input compatibility and document disconnected-device revocation limits.

Acceptance:

- [ ] Caller-supplied role/site cannot expand access; revocation blocks new online writes without claiming instant remote wipe.
- [ ] Category changes have an old-client recovery path; security admin cannot silently become proof approver.

Sources: Document 5, p. 17, FEAT-21: Access and approved configuration; Document 5, p. 19, 14. Permissions and visible actions

### E16: Optional public explanation page

Phase: Stretch. Proposed owner: E + A. Estimate: not allocated. Dependencies: E09, E13.

A minimal honest public page explains who SHIELD serves without delaying the working loop.

Release: M1. Canonical features: FEAT-22. Screens: PUB-01.

Stories:

- E16-S1: PUB-01 contains purpose, users, report→review→action, limitations, Sign in, Help and Privacy.
- E16-S2: Default public_landing flag false; when omitted, root leads to login/help. Publish only real project-operated contact channels.

Acceptance:

- [ ] All links reach implemented destinations; no fabricated partners, official endorsement, accuracy figures, testimonials or checkout.
- [ ] Removing the page leaves app access and every M0 journey intact.

Sources: Document 5, p. 17, FEAT-22: Minimal public explanation

### E17: Optional related-observation review

Phase: Stretch. Proposed owner: B + C. Estimate: not allocated. Dependencies: E09.

Reviewers can link plausible nearby observations while retaining each original record and receipt.

Release: M1. Canonical features: FEAT-16. Screens: CASE-01.

Stories:

- E17-S1: Query authorized site, usable locations, proposed 250m/24h observation-time window and visible quality flags.
- E17-S2: Link to a reviewed case with reason; preserve all source reports, own receipts and versioned history.
- E17-S3: Keep related_observations default false; remove panel when unsupported. Treat byte reuse as a candidate, never proof of fraud.

Acceptance:

- [ ] No cross-scope leakage, destructive merge or automatic transitive A–B–C incident grouping.
- [ ] Repeated contributions may be capped for ranking without deleting evidence; switch-off keeps M0 review/assignment usable.

Sources: Document 5, p. 16, FEAT-16: Candidate related observations

## Decisions still open

### Event rules and availability

Prebuild and AI-assistance rules were not supplied. Five people × four focused hours/day is still an assumption. E checks rules and confirms availability before product coding. If prebuild is prohibited, prepare learning/design and implement report → review → closure only in the official window.

Proposed owner: E. Gate: Before product coding.

### Who responds, and where?

Software cannot make an unstaffed reporting channel accountable. Choose one demonstration corridor and fictional scope now; obtain a named operational sponsor and response window before real intake.

Proposed owner: E. Gate: Before pilot.

### Reporter identity and closure authority

A badge cannot guarantee confidentiality, and contractors must not approve their own work. Agree role/site access, identity exceptions, private receipts and an independent closure reviewer.

Proposed owner: B + E. Gate: Before pilot.

### Translations and reference locations

Odia strings and sensitive-place layers have not been validated. Use reviewed key strings; mark reference layers illustrative until source, licence and field verification are recorded.

Proposed owner: D + E. Gate: Before community use.

### Mandatory scope exceeds capacity

The fifth specification makes missing M0 shell, receipts and API work explicit. The revised proposal is 110 person-hours against 96 available. E confirms more availability or an explicitly smaller demonstration before committing dates. Keep M1/P1 out of M0; never cut evidence integrity or imply the full acceptance suite passed when work was omitted.

Proposed owner: E + all. Gate: Before committing M0.

## Release gates

- [ ] Event prebuild/AI rules and availability confirmed
- [ ] Offline save survives a physical-phone browser restart
- [ ] Dropped-response replay returns one logical report
- [ ] Wrong-scope access and self-approved closure are denied
- [ ] Full loop succeeds twice, with AI disabled
- [ ] Database and referenced evidence restored in staging
- [ ] Fixture labels, pending media, language and keyboard checks pass
- [ ] Fallback recording and five-person explanation are ready

## Pilot and economics

After the demo, follow the eight-week conditional pilot in E11/E12. The north-star is actionable verified reports with an accountable disposition within an agreed staffed response window, not raw report count or closure speed. Baseline review time first; the PRD’s 30% reduction and ≥95% closure quality are proposed targets, not current results. Offline durability and sync integrity must pass the declared device/replay matrix.

PRD planning estimates: demo hosting/storage ₹0–2,000; eight-week pilot ₹49,000–107,000, including infrastructure, coordination and setup/travel. Build labour is separate. These are supplied planning arithmetic, not current quotes or validated pricing. Obtain actual provider quotes and buyer commitments before spending.

Stop/redesign triggers: no response owner → no public intake; lost drafts → no unsupervised pilot; confidentiality concerns → change governance; no useful AI advantage → keep human review; no funding/process ownership → no claim of demand.

## Source register

- Document 1: [Product requirements](../01_SHIELD_Product_PRD.pdf) — 20 pages. Product boundary, FR01–FR16, response workflow, acceptance, capacity and pilot economics.
- Document 2: [Brand & field UX](../02_SHIELD_Brand_and_UX.pdf) — 19 pages. Identity, exact palette, role journeys, honest receipts, accessible components and device research.
- Document 3: [Technical blueprint](../03_SHIELD_Technical_Blueprint.pdf) — 32 pages. Schema, API contracts, offline outbox, private media, roles, worker and release gates.
- Document 4: [System design & DSA](../04_SHIELD_System_Design_Backend_DSA.pdf) — 35 pages. Implementation concepts; refines sync commit ordering, worker fencing and the eight-day preparation plan.
- Document 5: [Website, app & feature contract](../05_SHIELD_Website_App_Feature_Specification.pdf) — 31 pages. Canonical problems/features/screens, narrowed M0/M1/P1 scope, six API extensions and twelve acceptance journeys.
