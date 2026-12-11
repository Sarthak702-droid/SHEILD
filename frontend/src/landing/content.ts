/* Single source of landing-page copy. Every claim traces to the PRD (01), brand/UX
   document (02), feature specification (05) or the repository README. No invented
   statistics, customers, endorsements or certifications. */

export const site = {
  name: 'SHIELD',
  descriptor: 'Field evidence. Accountable response.',
  title: 'SHIELD · Mining-dust field evidence and accountable response',
  description:
    'Offline-first field evidence and case accountability for suspected mining-dust events around haul roads and settlements. Reports survive lost connectivity, reach a human reviewer, become assigned field work and close only after independent verification.',
  url: 'https://shield-field-evidence.vercel.app',
  repo: 'https://github.com/Sarthak702-droid/SHEILD',
  region: 'Joda–Barbil ore belt · Keonjhar district, Odisha',
  // Who is behind the product and how to reach them. Fill these before a public launch; empty
  // fields are not rendered, and the repository link is always shown.
  organisation: '',
  contactEmail: '',
  languages: 'English · Odia version in review',
};

/* Four destinations plus Help and Sign in. The problem, Capabilities and Boundaries stay reachable
   by scrolling and from the footer; they are sections, not primary navigation. */
export const nav = [
  {href: '#how-it-works', label: 'How it works'},
  {href: '#roles', label: 'Roles'},
  {href: '#evidence', label: 'Evidence & security'},
];
/* The mobile menu lists every section, since the progress bar and scroll-spy are desktop only. */
export const navMore = [
  {href: '#problem', label: 'The problem'},
  {href: '#simulator', label: 'Try the loop'},
  {href: '#capabilities', label: 'Capabilities'},
  {href: '#boundaries', label: 'Boundaries'},
  {href: '#access', label: 'Access and contact'},
];

export const hero = {
  eyebrow: 'Mining-dust field evidence · Joda–Barbil ore belt, Odisha',
  headline: ['Dust reported on the haul road.', 'Prove what happened next.'],
  lede:
    'SHIELD is an offline-first reporting and case-accountability platform for suspected mining-dust events around roads and settlements. A report survives lost connectivity, reaches a human reviewer, becomes assigned field work, and closes only after an independent check.',
  // Most visitors have no account (access is invited), so the hero sends them to the walkthrough
  // and to the pilot conversation. Sign-in stays in the header for invited users.
  primary: {label: 'See how a case moves', href: '#how-it-works'},
  secondary: {label: 'Request a pilot conversation', href: '#access'},
  note: 'Invited access only. Public self-registration is intentionally not offered in this release.',
  // Three product facts under the actions, and one limit. Each is a shipped behaviour, not a metric.
  proof: ['Works without signal', 'Human-reviewed triage', 'Independent closure'],
  limit: {label: 'Does not measure AQI', href: '#boundaries'},
  // Shorter lede for phones, where the full paragraph pushes the actions below the fold.
  ledeShort: 'Offline-first reporting and case accountability for suspected mining-dust events. A report survives lost signal, reaches a human reviewer, becomes field work, and closes only after an independent check.',
  // Ambient background footage. Decorative: it carries no information the copy does not.
  footage: {
    webm: '/media/haul-road-bg.webm',
    mp4: '/media/haul-road-bg.mp4',
    poster: '/media/haul-road-poster.webp',
    tag: 'Field footage · Haul corridor',
    play: 'Play video',
    pause: 'Pause video',
  },
  // Case dossier shown beside the headline. A worked example of one report moving through the
  // real state machine (see receiptStates); the times, unit and identifiers are sample data and
  // the card says so. The region and coordinates are the Joda–Barbil belt.
  dossier: {
    id: 'Case 5F9A5199',
    corridor: 'Joda–Barbil haul corridor',
    position: '22.02° N, 85.43° E',
    sample: 'Sample record',
    status: 'Closed · independent check',
    label: 'Case custody steps',
    summary: 'Closed after an independent check · see the 5 handoffs',
    footer: 'Event history preserved · 5 / 5 handoffs',
    checksum: 'Photo checksum SHA-256 · verified',
    stages: [
      {
        n: '01',
        title: 'Offline field capture',
        role: 'Reporter',
        time: '06:42',
        states: 'Saved on this device',
        body: 'Category, GPS fix and photo committed locally in a dead zone on the haul road. The app says “saved on this device” only after the local transaction commits; nothing pretends to be received.',
      },
      {
        n: '02',
        title: 'Sync with a stable receipt',
        role: 'Sync engine',
        time: '06:56',
        states: 'Saved on this device → Received',
        body: 'Synced 14 minutes later under a stable idempotency key when signal returned. Interrupted retries created no duplicate; the photo registered separately with its own status.',
      },
      {
        n: '03',
        title: 'Human review and assignment',
        role: 'Reviewer',
        time: '07:10',
        states: 'Under review → Inspection assigned',
        body: 'A named reviewer recorded the decision from the site-scoped queue and assigned an inspector with a due time. The decision carries actor, time and reason.',
      },
      {
        n: '04',
        title: 'Inspection, then mitigation evidence',
        role: 'Inspector · Contractor',
        time: '09:15',
        states: 'Visit recorded → Action pending',
        body: 'The inspector recorded “observed” with evidence. A separate mitigation task went to a contractor, who uploaded after-photos and requested review.',
      },
      {
        n: '05',
        title: 'Closure by someone else',
        role: 'Independent reviewer',
        time: '11:05',
        states: 'Awaiting independent review → Closed',
        body: 'A reviewer who did not perform the work verified the proof and closed the case with an outcome reason. Self-approval is blocked; every prior event stays locked.',
      },
    ],
  },
};

export const receiptStates = [
  {state: 'Saved on this device', note: 'Local transaction committed. Not received yet.', kind: 'local'},
  {state: 'Received', note: 'Server receipt with observation and received time.', kind: 'server'},
  {state: 'Under review', note: 'A named reviewer has recorded human review.', kind: 'server'},
  {state: 'Inspection assigned', note: 'Authorized inspector with a due time.', kind: 'server'},
  {state: 'Visit recorded', note: 'Observed, not observed or unable to access, with reason.', kind: 'server'},
  {state: 'Action pending', note: 'Mitigation task assigned to a contractor.', kind: 'server'},
  {state: 'Awaiting independent review', note: 'Proof submitted. Self-approval is blocked.', kind: 'server'},
  {state: 'Closed', note: 'Independent closure with outcome reason. Reopening keeps history.', kind: 'closed'},
] as const;

export const problem = {
  eyebrow: '01 — The operating problem',
  heading: 'A map of complaints is not a response.',
  intro:
    'Around the Joda–Barbil belt, ore haul roads pass settlements, schools and clinics. District planning documents for Barbil record mining- and transport-related air-pollution concerns, and a 2026 cross-sectional household study across eight Keonjhar villages describes the health and environmental conditions communities report. What is missing is not awareness. It is a dependable path from an observation to an accountable disposition.',
  failures: [
    {
      title: 'Reports that nobody owns',
      body: 'WhatsApp threads and spreadsheets collect observations, but ownership, due times and closure reasons live in people’s heads. The primary failure mode in dust reporting is collecting observations that nobody has the authority, time or resources to close.',
    },
    {
      title: 'Evidence lost with the signal',
      body: 'Connectivity along haul corridors is unreliable. A form that only submits while online, or that shows a fake “sent” state, loses the photo, the location and the trust of the person who captured it.',
    },
    {
      title: 'Closure without proof',
      body: 'When the contractor who did the suppression work also confirms it is done, the record proves nothing. Accountable response needs separation of duties and an evidence timeline that survives reopening.',
    },
  ],
  diagramCaption:
    'Schematic corridor section: pit benches, haul road, settlement. Suspected dust events are reported from the road and settlement edge; the product routes them to inspection and documented action.',
  sources: [
    {label: 'Master Plan for Barbil – 2030 (Government of Odisha, Special Planning Authority)'},
    {label: 'Sahoo et al., Discover Public Health, June 2026: mining operations and community health in Odisha'},
    {label: 'State Pollution Control Board, Odisha: advisory of 4 December 2025 on dust-generating points and road cleaning'},
  ],
  sourcesNote:
    'These are regional context from published sources, not measurements made by this product. SHIELD has not been field-validated; see Boundaries.',
};

export const solution = {
  eyebrow: '02 — What SHIELD changes',
  heading: 'One loop. Every step owned, timed and reviewable.',
  intro:
    'SHIELD does not try to measure air quality from a phone. It makes the human response to a suspected dust event explicit: who looked, who was assigned, what they found, what was done, and who independently confirmed it.',
  before: {
    title: 'Familiar workflow',
    rows: [
      'Photo sent to a group chat; follow-up depends on who is online.',
      'Spreadsheet status edited by anyone; history overwritten.',
      'Submission fails without signal; the reporter retries or gives up.',
      'Contractor marks the job done; nobody independently checks.',
      'Exports mix reporter identity with operational data.',
    ],
  },
  after: {
    title: 'With SHIELD',
    rows: [
      'Observation saved locally first, then synced with a stable receipt.',
      'Every change is an append-only event with actor, time and reason.',
      'Drafts, photos and outbox survive reload and browser restart.',
      'Closure requires after-evidence or a documented exception, approved by a different person.',
      'Case exports carry provenance and measurement limitations; reporter identity is excluded by default.',
    ],
  },
};

export const steps = [
  {
    n: '01',
    role: 'Reporter',
    title: 'Capture safely, even without signal',
    body: 'Category, GPS or landmark, optional photo and note. The local transaction commits before the app says “Saved on this device”. Nothing pretends to be received by the server.',
    surface: '/app/report',
    stage: 'field',
  },
  {
    n: '02',
    role: 'Sync engine',
    title: 'Sync with a retry-safe receipt',
    body: 'When connectivity returns, the outbox sends each report with a stable idempotency key. Interrupted retries never create duplicates; metadata and photos sync separately with their own status.',
    surface: '/app/sync',
    stage: 'outbox',
  },
  {
    n: '03',
    role: 'Reviewer',
    title: 'Human review and assignment',
    body: 'The site-scoped queue shows received time, observation time, accuracy radius, source and photo status. The reviewer records a decision and assigns an inspector with a due time.',
    surface: '/console/review',
    stage: 'review',
  },
  {
    n: '04',
    role: 'Inspector · Contractor',
    title: 'Inspection, then mitigation evidence',
    body: 'The inspector records observed, not observed or unable to access, with reason and evidence. A separate mitigation task goes to a contractor, who uploads proof and requests review.',
    surface: '/app/tasks',
    stage: 'proof',
  },
  {
    n: '05',
    role: 'Independent reviewer',
    title: 'Closure by someone else',
    body: 'A reviewer who did not perform the work verifies the proof or exception and closes, requests rework or reopens. Prior closure history is preserved, and the reporter sees the permitted disposition.',
    surface: '/console/cases',
    stage: 'closure',
  },
] as const;

export const stages = {
  sampleTag: 'Sample record',
  outbox: {
    title: 'Outbox',
    count: '2 queued · 1 sent',
    rows: [
      {name: 'Haul Rd km 4.2 · Heavy dust plume', state: 'Received', time: '06:56', kind: 'done'},
      {name: 'Settlement edge · Dust on rooftops', state: 'Photo 1 of 1 · 64%', time: 'uploading', kind: 'active'},
      {name: 'Crusher approach · Visible plume', state: 'Saved on this device', time: 'waiting for signal', kind: 'local'},
    ],
    footer: 'Stable idempotency key per report · interrupted retries never duplicate',
  },
  proof: {
    title: 'Mitigation task',
    subtitle: 'Water-tanker pass · Haul Rd km 4.2',
    assignee: 'Contractor',
    due: 'Due 11:00',
    checks: ['After-photo attached · SHA-256 verified', 'Suppression activity recorded with time', 'Independent review requested 10:48'],
    state: 'Awaiting independent review',
  },
  closure: {
    title: 'Closure decision',
    route: 'POST /api/v1/cases/{id}/closure-decision',
    approver: 'Independent reviewer',
    actor: 'Contractor who submitted proof',
    outcome: 'Closed · suppression documented',
    blocked: '403 · You cannot approve or review your own proof, even with several roles.',
    note: 'Approver and proof actor must differ. Prior events stay locked; reopening appends.',
  },
};

export const capabilities = {
  eyebrow: '03 — Capabilities',
  heading: 'Built around what fails in the field.',
  items: [
    {
      id: 'offline',
      title: 'Offline durability with honest receipts',
      who: 'Reporters, facilitators and inspectors on haul corridors.',
      problem: 'Captured evidence disappears when the connection does, or a progress bar lies about delivery.',
      how: 'Drafts, photo blobs and the outbox persist in IndexedDB in one atomic transaction. A visible outbox count, explicit retry and an auth-required pause keep unsent work on the device.',
      outcome: 'A report captured without signal is the same report the reviewer eventually sees, with its original observation time.',
      proof: 'IndexedDB · atomic draft + photo blob + outbox',
    },
    {
      id: 'priority',
      title: 'Explainable inspection priority',
      who: 'Reviewers deciding what to inspect first.',
      problem: 'Opaque scores invite false precision; unreviewed reports get treated as verified.',
      how: 'A rule-based score combines reviewer-confirmed visual relevance, proximity to a verified sensitive place, independent recent reports, age and corroboration. Unknown components produce an interval, not a number.',
      outcome: 'The queue shows “Needs review” until a human has looked; every factor is visible and overridable with reason.',
    },
    {
      id: 'geofence',
      title: 'Location quality and site boundaries',
      who: 'Reviewers and site owners.',
      problem: 'A GPS fix with a 400 m radius and a report from outside the corridor look identical in a chat thread.',
      how: 'Each observation records accuracy radius and source (device GPS or landmark). Sites can publish a boundary; reports are labelled inside site, buffer zone or outside site using PostGIS distance checks.',
      outcome: 'Location uncertainty is shown, not hidden, and jurisdiction questions surface before assignment.',
    },
    {
      id: 'duties',
      title: 'Separation of duties, enforced server-side',
      who: 'Site environmental teams and the people who audit them.',
      problem: 'If the contractor can approve their own closure, the record proves nothing.',
      how: 'Capabilities are resolved per request from site memberships. Self-approval is rejected by the API, not merely hidden by the interface. Admin status alone grants no case access.',
      outcome: 'A closed case always names a different approver from the person who did the work.',
      proof: 'POST /cases/{id}/closure-decision → 403 · own proof',
    },
    {
      id: 'media',
      title: 'Evidence integrity',
      who: 'Everyone who later relies on the record.',
      problem: 'Public photo links and silent re-uploads make evidence easy to leak and easy to doubt.',
      how: 'Originals live in private storage behind actor-bound signed URLs. A fenced worker produces derivatives and verifies SHA-256 checksums across original and processed media.',
      outcome: 'Every photo in a case has a checksum, an owner and a validation state.',
    },
    {
      id: 'export',
      title: 'Exports that state their limits',
      who: 'Site owners and authorized regulators.',
      problem: 'A spreadsheet without timestamps, provenance or caveats gets quoted as proof of violation.',
      how: 'Scoped CSV and printable case summaries include the state timeline, provenance and measurement limitations. Reporter identity is excluded by default; export is a separately authorized capability.',
      outcome: 'What leaves the system carries the same honesty as what is inside it.',
    },
  ],
};

export const priorityFactors = [
  {key: 'V', label: 'Visual relevance', weight: 30, note: 'Reviewer-confirmed; unknown until reviewed'},
  {key: 'N', label: 'Proximity concern', weight: 25, note: 'Distance to a verified sensitive place'},
  {key: 'R', label: 'Independent reports', weight: 20, note: 'Recent reports in a 250 m / 24 h group'},
  {key: 'A', label: 'Age', weight: 15, note: 'Hours since received, capped at 24'},
  {key: 'C', label: 'Corroboration', weight: 10, note: 'None, independent, or field observation'},
];

export const roles = {
  eyebrow: '04 — Role-scoped workspaces',
  heading: 'Each role sees its job. Nothing more.',
  intro:
    'Memberships and capabilities are resolved on the server for every request. URL changes, browser selectors and identity metadata grant no authority. The previews below describe what each role can do; they are not a dashboard.',
  // Capabilities per role as resolved by the server (backend/app/permissions.py). The site owner
  // row is the configuration-owner grant; export is a separate grant layered on case review.
  surfaces: [
    {label: 'Field report', route: 'POST /api/v1/reports', cap: 'report.create'},
    {label: 'Own receipts', route: 'GET /api/v1/reports/{id}', cap: 'report.own'},
    {label: 'Assigned tasks', route: 'GET /api/v1/tasks', cap: 'task.assigned'},
    {label: 'Review queue', route: 'GET /api/v1/cases', cap: 'case.review'},
    {label: 'Closure decision', route: 'POST /api/v1/cases/{id}/closure-decision', cap: 'case.close'},
    {label: 'Site configuration', route: '/console/settings', cap: 'settings.read'},
    {label: 'Access console', route: 'GET /api/v1/access', cap: 'access.manage'},
    {label: 'Scoped export', route: 'export.create', cap: 'export.create'},
  ],
  items: [
    {role: 'Reporter', route: '/app/report', caps: ['report.create', 'report.own', 'field.sync'], notes: {}, can: ['Capture observations offline or online', 'Attach optional photo and GPS or landmark', 'Follow private receipts and event history'], cannot: ['See other reporters’ records', 'See staff proof or review queues']},
    {role: 'Inspector', route: '/app/tasks', caps: ['report.create', 'report.own', 'field.sync', 'task.assigned', 'inspection.record', 'mitigation.record'], notes: {'task.assigned': 'Current assignment only'}, can: ['Execute assigned site inspections', 'Record findings with reason and evidence', 'Save offline intent and sync later'], cannot: ['Act outside the active assignment, site and task kind']},
    {role: 'Contractor', route: '/app/tasks', caps: ['report.own', 'field.sync', 'task.assigned', 'mitigation.record'], notes: {'task.assigned': 'Mitigation tasks only'}, can: ['Submit mitigation results and proof', 'Request independent closure review'], cannot: ['Execute inspections', 'Approve own closure']},
    {role: 'Reviewer', route: '/console/review', caps: ['report.create', 'report.own', 'field.sync', 'case.review', 'case.assign', 'case.close', 'case.reopen'], notes: {'case.close': 'Never own proof', 'export.create': 'Separate grant'}, can: ['Triage the site-scoped queue', 'Assign inspectors and contractors with due times', 'Approve closure, request rework or reopen'], cannot: ['Execute tasks without a separate assignment', 'Approve work they performed']},
    {role: 'Site owner', route: '/console/settings', caps: ['settings.read', 'settings.approve'], notes: {'settings.read': 'Publishes proposals'}, can: ['Publish versioned operational configuration', 'Define categories, actions and SLA deadlines'], cannot: ['Alter source evidence']},
    {role: 'Tenant admin', route: '/console/access', caps: ['access.manage', 'settings.read', 'settings.write'], notes: {'settings.read': 'Proposes, cannot publish'}, can: ['Invite users', 'Grant or revoke site memberships with an audit reason'], cannot: ['Read or write operational cases', 'Self-promote or self-revoke']},
  ],
};

export const evidence = {
  eyebrow: '05 — Evidence & security',
  heading: 'Verifiable, not just claimed.',
  intro:
    'SHIELD is open source. The figures below are the latest results recorded in the repository documentation, not marketing estimates, and anyone can re-run them.',
  facts: [
    {value: '91', label: 'Backend integration tests', detail: 'Row-level security, advisory locks, idempotency, worker leases, MFA'},
    {value: '50', label: 'Browser scenarios', detail: 'Offline restart recovery, 20-report bursts, 360 px reflow, four-role loop'},
    {value: '25', label: 'Row-level isolated tables', detail: 'Tenant, site and case scoped keys; append-only audit'},
    {value: '0', label: 'Restore-drill mismatches', detail: 'Backup restore with SHA-256 object verification'},
  ],
  factsNote: 'Latest results recorded in the repository as of the current build. Anyone can re-run them.',
  factsLink: {label: 'View verification architecture', href: site.repo + '/blob/main/docs/PRODUCT_READINESS.md'},
  controls: [
    {title: 'Identity and MFA', body: 'Supabase Google sign-in (PKCE), email one-time codes and optional TOTP. When a factor is enrolled, AAL2 is enforced on every mutation and export.'},
    {title: 'Request integrity', body: 'Origin and CSRF checks, stable UUID idempotency keys and expected-version guards; stale revisions return a conflict instead of overwriting.'},
    {title: 'Private media', body: 'No public buckets or listing. Originals and derivatives are served through actor-bound signed URLs and checksum-verified by a fenced worker.'},
    {title: 'Transport policy', body: 'Strict content-security policy with no remote scripts, styles or fonts; HSTS; frame embedding denied.'},
  ],
  screens: [
    {src: 'case-desktop', alt: 'Case detail view showing the evidence timeline, photo validation states and permitted next actions for a reviewer', caption: 'Case detail and evidence timeline'},
    {src: 'access-desktop', alt: 'Access console listing site memberships with roles, audit reasons and the invitation form', caption: 'Role and access governance'},
    {src: 'case-mobile', alt: 'Mobile case receipt showing the local and server status of a report', caption: 'Reporter receipt on a 360 px screen'},
    {src: 'sign-in-mobile', alt: 'Mobile sign-in screen for invited accounts', caption: 'Invited sign-in'},
  ],
  screensNote: 'Rendered views from the current build. Every site, report and person shown is a sample record.',
};

export const boundaries = {
  eyebrow: '06 — Boundaries',
  heading: 'What SHIELD deliberately does not do.',
  intro: 'These limits are part of the product, printed beside AI output and in export headers.',
  items: [
    'It does not measure AQI or particulate concentration. A photo is an observation, not an instrument reading.',
    'It does not establish legal violations, attribute a pollution source, or certify health outcomes. “Closed” never means the air is safe.',
    'It does not run public, anonymous intake. Access is invited and site-scoped; a supervised community-intake design is separate work.',
    'It does not replace instrument monitoring or regulatory reporting. It helps decide where to inspect and proves what was done.',
    'The hosted environment is a demonstration on sample data with no live sponsor response. Field validation, Odia localization review and pilot governance remain open release gates.',
  ],
};

export const access = {
  eyebrow: '07 — Access',
  heading: 'Discuss a pilot, or read the code.',
  body:
    'SHIELD is being prepared for a controlled pilot with a site environmental team and a named response supervisor. There is no public sign-up, pricing or waitlist, and we will not pretend otherwise.',
  pilot: 'If you operate a corridor like this and want to discuss a pilot, write to the team. Invited users sign in from the header.',
  contact: {label: 'Write to the team'},
  repository: {label: 'Open the repository', href: site.repo},
  signIn: {label: 'Sign in · invited users', href: '/login'},
  tertiary: {label: 'Read the help guide', href: '/help'},
};

export const footer = {
  product: [
    {label: 'The problem', href: '#problem'},
    {label: 'How it works', href: '#how-it-works'},
    {label: 'Capabilities', href: '#capabilities'},
    {label: 'Roles', href: '#roles'},
    {label: 'Boundaries', href: '#boundaries'},
  ],
  resources: [
    {label: 'Help and safe capture', href: '/help'},
    {label: 'Privacy and demo notice', href: '/privacy'},
    {label: 'Source code', href: site.repo},
    {label: 'Role access contract', href: site.repo + '/blob/main/docs/ROLE_ACCESS.md'},
  ],
  legal:
    'Demonstration environment. Seeded sites, reports and people are sample records. SHIELD is a working project identity, not a registered trademark.',
};
