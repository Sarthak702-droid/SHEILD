import {useSyncExternalStore} from 'react';

// English is the tested source of truth. Odia is a DRAFT that has not been reviewed by a fluent
// speaker (FEAT-19): every Odia string falls back to its English key, never to a blank label.
// Only interface strings are translated. Reporter text, landmarks, notes, server disposition text
// and reviewer questions are shown exactly as stored.
export const english = {
  'report.title': 'Report dust',
  'report.guidance': 'Record a suspected observation. Only capture when safe.',
  'report.category': 'Category',
  'report.dust': 'Suspected dust event',
  'report.road': 'Road condition',
  'report.other': 'Other observation',
  'report.observed': 'Observed at',
  'report.where': 'Where did you observe it?',
  'report.locationFallback': 'Use a landmark if GPS is denied or inaccurate.',
  'report.landmark': 'Landmark',
  'report.landmarkRequired': 'required without GPS',
  'report.landmarkExample': 'e.g. Road junction near the community hall',
  'report.note': 'What did you observe?',
  'report.required': 'required',
  'report.optional': 'optional',
  'report.conditionalProof': 'required if no photo supplied',
  'report.limits': 'This records an observation, not a concentration measurement or accusation.',
  'report.privacy': 'What is collected and who sees it',
  'report.recovering': 'Recovering any saved local draft…',
  'report.savingEdits': 'Draft edits are being saved locally…',
  'report.saving': 'Saving locally…',
  'report.photoStage': '1 · Photo or skip',
  'report.factsStage': '2 · Confirm facts',
  'report.receiptStage': '3 · Local receipt',
  'report.stages': 'Report stages',
  'report.site': 'Reporting site',
  'report.gpsLocation': 'Approximate device location ±{m} m. Source: GPS.',
  'report.siteInactive':
    'This saved draft belongs to a site where your reporting access is no longer active. Keep the draft and contact your coordinator.',
  'geo.inside': 'Inside site corridor boundary.',
  'geo.buffer': 'Within site buffer zone (~{m} m from corridor).',
  'geo.outside': 'Outside configured site boundary (~{m} m away) — report will still be accepted and flagged for review.',
  'capture.choose': 'Camera or gallery',
  'capture.title': 'A photo helps. Your safety comes first.',
  'capture.limits': 'Use camera or gallery, or continue without one. Up to 3 JPEG/PNG images, each at most 5 MB.',
  'photo.remove': 'Remove',
  'photo.removeLabel': 'Remove photo {n}',
  'photo.preview': 'Local evidence preview',
  'action.continue': 'Continue',
  'action.skipPhoto': 'No photo / unsafe to capture',
  'action.saveReport': 'Save report on this device',
  'action.sync': 'Sync now',
  'action.gps': 'Use GPS',
  'action.removeLocation': 'Remove location',
  'action.backPhoto': 'Back to photo',
  'action.refresh': 'Refresh',
  'action.refreshing': 'Refreshing…',
  'action.preparing': 'Preparing…',
  'action.continueEditing': 'Continue editing',
  'action.refreshDisposition': 'Refresh disposition',
  'common.notYet': 'not yet',
  'common.none': 'none',
  'common.notAvailable': 'Not available',
  'common.unknown': 'Unknown',
  'receipt.locationCorrected': 'A reviewer recorded a separate location correction. Your original reported position and accuracy are retained.',
  'receipt.local': 'Saved on this device',
  'receipt.received': 'Report received',
  'receipt.waiting': 'Not received yet. Reconnect and use Sync now.',
  'receipt.partial': 'Metadata acknowledged. Photos and case disposition are shown separately.',
  'receipt.loading': 'Loading own receipt…',
  'receipt.unavailable': 'Receipt not available',
  'receipt.unavailableText': 'This receipt is not in your permitted local records. Refresh My reports while connected.',
  'receipt.draftTitle': 'Draft on this device',
  'receipt.draftSub': 'Continue editing and save this draft before sending.',
  'receipt.observed': 'Observed',
  'receipt.serverReceived': 'Server received',
  'receipt.notReceived': 'Not received yet',
  'receipt.delivery': 'Delivery',
  'receipt.localOnly': 'Local only',
  'receipt.disposition': 'Case disposition',
  'receipt.reviewPending': 'Received; review pending',
  'receipt.noCase': 'No server case yet',
  'receipt.closureNote': 'A reviewed closure is not a statement that air is safe.',
  'receipt.noNote': 'No additional note.',
  'receipt.history': 'Report history',
  'receipt.photos': 'Photos',
  'receipt.noPhoto': 'No photo supplied. A source photo is optional.',
  'receipt.replacePhotos': 'Replace rejected or expired photos',
  'receipt.savingPhotos': 'Saving replacement photos…',
  'receipt.private': 'Private receipt · last refreshed {when}.',
  'receipt.deliveryHelp': 'Delivery help',
  'reports.sub': 'Your own local records and permitted server dispositions.',
  'reports.empty': 'No reports yet',
  'reports.emptyText': 'Record an observation when it is safe.',
  'reports.gpsOnly': 'Approximate GPS observation',
  'reports.receipt': 'Receipt {id}',
  'reports.localPhoto': '{n} local photo',
  'reports.localPhotos': '{n} local photos',
  'reports.noPhoto': 'No photo supplied',
  'reports.replyNeeded': 'Reply needed',
  'info.title': 'Question from the reviewer',
  'info.asked': 'Asked {when}',
  'info.answered': 'Your reply was received {when}: “{reply}”. The case is back under review.',
  'info.withdrawn': 'The reviewer recorded a decision without needing a reply. No action is needed.',
  'info.reply': 'Your reply',
  'info.help':
    'Answer only what you know. Do not add names, phone numbers or health details. Replies need a connection; they are not saved for later sending.',
  'info.empty': 'Write a reply before sending.',
  'info.retry': 'Your reply is still here; retry when connected.',
  'info.sending': 'Sending…',
  'info.send': 'Send reply',
  'info.connect': 'Connect to send reply',
  'info.refresh': 'Refresh disposition to see whether a reply is still needed.',
  'info.sentRefreshPending': 'Your reply was received. Refresh disposition to update this page.',
  'draft.saved': 'Draft saved on this device. Not received yet.',
  'error.quota': 'Could not save on this device. Keep this page open, remove an optional photo or free space, and retry.',
  'error.location': 'Location could not be acquired. Enter a landmark or continue with a known approximate location.',
  'error.requiredLocation': 'Add a landmark or a usable location.',
  'error.photos': 'Use up to three nonempty JPEG/PNG images, each at most 5 MB. You may continue without a photo.',
  'error.fields': 'Check the category, landmark (up to 500 characters) and note (up to 2,000 characters).',
  'error.time': 'Check the observation time. It cannot be more than one day in the future.',
  'error.observedInvalid': 'Enter a valid observation date and time.',
  'error.owner': 'Open the saved record as its original author before changing it.',
  'error.alreadySaved': 'This report is already saved for sending. Open its receipt to inspect it.',
  'error.shell': 'Offline preparation could not finish. Keep connectivity and retry Prepare for field.',
  'error.storage': 'Device storage could not be opened. Keep this page open and restore browser storage access before retrying.',
  'error.reportAccess': 'Reporting access is no longer active for this site. Keep the draft and contact your coordinator.',
  'error.siteSwitch': 'Connect and prepare this site before switching.',
  'error.signingOut': 'Signing out. This change was not saved on this device.',
  'error.signedOutChange': 'You are signed out on this device. This change was not saved.',
  'error.signedOutPrepare': 'You are signed out on this device. Sign in again to prepare field data.',
  'error.signedOutSend': 'You are signed out on this device. Sign in again to send these records.',
  'error.signedOutRefresh': 'You are signed out on this device. Sign in again to refresh your reports.',
  'error.originalAuthor': 'Sign in as the original author to send these records.',
  'error.photoExpired': 'Photo upload expired. Replace it; the saved report or task intent is retained.',
  'error.photoRejectedTask': 'Photo rejected. Replace it; the report or task intent is retained.',
  'error.photoRejected': 'Photo rejected. Replace it; the report is retained.',
  'error.photoPending': 'Report received; photo validation is still pending. Retry shortly.',
  'error.taskRole': 'This task kind is not assigned to your current site role.',
  'error.taskIntentExists': 'This task version already has saved intent. Open Sync to inspect it before creating another command.',
  'error.sourceUnavailable': 'Saved source is unavailable for this author. Keep this operation and reconcile it.',
  'error.receiptOwner': 'A local receipt ID belongs to another author. Its records have been retained.',
  'error.replaceProof': 'Only rejected or expired proof awaiting its first accepted result can be replaced.',
  'error.replaceProofReason': 'Provide replacement proof or retain the saved exception reason.',
  'error.ownTaskIntent': 'Open your own saved task intent.',
  'error.taskMayExist':
    'The server may already have this result. Keep the saved command and ask the reviewer to resolve the current task before creating another result.',
  'error.reconcileOnly': 'Only unaccepted, blocked task intent can be deliberately reconciled.',
  'error.closureNotPending': 'This case is no longer awaiting a closure review request.',
  'error.differentActor': 'A different actor has pending evidence on this device. Sign in as the original author.',
  'help.safeCapture': 'Safe capture & recovery help',
  'sync.title': 'Sync centre',
  'sync.sub': 'Local work is retained until its server acknowledgment.',
  'sync.pending': '{n} pending operations',
  'sync.last': 'Last successful sync: {when}',
  'sync.oldest': 'Oldest queued: {when}',
  'sync.syncing': 'Syncing…',
  'sync.source': 'Source observation',
  'sync.result': 'Task result / review request',
  'sync.saved': 'Saved {when} · attempts {n}',
  'sync.replaceProof': 'Replace rejected or expired task proof',
  'sync.reconcile': 'Review and revise saved task intent',
  'sync.reconcileClosure': 'Refresh case version and retry review request',
  'sync.closureException': 'Exception reason (required if proof photos are unavailable)',
  'sync.paused': 'Automatic sending is paused. Sign in as the original author, then use Sync now.',
  'sync.resultReceived': 'Result received. Its separate review request may still be pending.',
  'sync.inspect': 'Inspect saved work',
  'sync.retryLimit': 'Automatic retries stopped after repeated server errors. Use Sync now to try again.',
  'sync.blocked':
    'Refresh current facts and compare with your local intent. This command is retained; it is not automatically overwritten or reassigned.',
  'sync.empty': 'No queued operations',
  'sync.emptyText': 'Your next local report or result will appear here until received.',
  'sync.prepare': 'Prepare shell configuration & tasks',
  'sync.keep':
    'Keep this device’s browser data while records are unsent. First-time login and final reviewer decisions need connectivity.',
  'sync.reauth': 'Reauthenticate as the original actor',
  'tasks.title': 'My tasks',
  'tasks.sub': 'Assigned work only. Cached facts show their last refresh.',
  'tasks.overdue': 'Overdue',
  'tasks.open': 'Open work',
  'tasks.done': 'Submitted & completed',
  'tasks.empty': 'No assigned tasks',
  'tasks.emptyText': 'A reviewer will assign permitted work with a named owner and due time.',
  'tasks.assigned': 'Assigned field task',
  'tasks.due': '{kind} · due {when}',
  'tasks.refreshed': 'Refreshed {when}',
  'task.versionChanged':
    'Task facts updated on the server (v{from} → v{to}). Review the current instructions before saving.',
  'task.retained': 'Your earlier saved version is retained. Check the current task and these values before saving again.',
  'task.draftError': 'Could not save this task draft. Keep this view open and remove an optional photo.',
  'task.timeError': 'Check the entered date and time.',
  'task.noteError': 'Enter an observation or action note.',
  'task.exceptionError': 'Provide action proof or explain an exception for independent review.',
  'task.fieldsError': 'Check the highlighted fields.',
  'task.photosError': 'Use up to three JPEG/PNG images, each at most 5 MB.',
  'task.recovering': 'Recovering saved task edits…',
  'task.unavailable': 'Task unavailable',
  'task.unavailableText': 'Open a permitted task online once before using its cached facts.',
  'task.inspectionTitle': 'Record inspection',
  'task.actionTitle': 'Record approved action',
  'task.uncertainty': 'Location uncertainty: use the assigned instructions.',
  'task.acknowledge': 'Acknowledge updated task',
  'task.versions': 'Task v{task} · case v{case}',
  'task.due': 'Due {when}',
  'task.approvedAction': 'Approved action:',
  'task.refreshFacts': 'Refresh current task facts',
  'task.finding': 'Visit finding',
  'task.visitTime': 'Visit time',
  'task.actionTime': 'Action time',
  'task.note': 'Observation / action note',
  'task.photos': 'Evidence photos',
  'task.photoLimits': 'JPEG/PNG, max 3 × 5 MB',
  'task.photoOrException': ' · photo or exception required',
  'task.exception': 'Evidence exception reason',
  'task.visitGps': 'Visit GPS',
  'task.optionalParen': '(optional)',
  'task.visitGpsText': 'Record field proximity relative to the reported site without blocking offline submission.',
  'task.captureGps': 'Capture visit GPS',
  'task.visitLocation': 'Visit location ±{m} m recorded.',
  'task.removeGps': 'Remove visit GPS',
  'task.pendingIntent':
    'Saving here creates pending local intent. Only accepted server results are submitted; a separate reviewer decides closure.',
  'task.notObserved': ' Not observed during a visit does not invalidate an earlier event.',
  'task.locked': 'This task is already submitted or accepted and cannot be overwritten locally.',
  'task.save': 'Save result on this device',
  'ready.storageError': 'Device storage could not be checked. Keep unsent work on this device and retry.',
  'ready.title': 'Field readiness',
  'ready.prepared': 'Prepared',
  'ready.needed': 'Preparation needed',
  'ready.shell': 'Offline shell & configuration',
  'ready.shellOk': 'Prepared on this device',
  'ready.shellNo': 'Connect and prepare before leaving',
  'ready.window': 'Offline access window',
  'ready.until': 'Until {when}',
  'ready.renew': 'Sign in online to renew',
  'ready.windowText': '{window}. Server sending still requires a valid session.',
  'ready.tasks': 'Saved tasks',
  'ready.tasksCount': '{n} cached · refresh before your shift',
  'ready.storage': 'Device storage',
  'ready.headroom': '{mb} MB estimated headroom',
  'ready.estimateNo': 'Estimate unavailable',
  'ready.persistYes': 'persistence granted',
  'ready.persistNo': 'persistence not granted',
  'ready.persistUnknown': 'persistence unknown',
  'ready.loss': 'Clearing browser data or losing this device can remove unsent work.',
  'ready.prepare': 'Prepare for field',
  'confirm.unsaved':
    'Your latest edits have not been saved on this device. Stay here to retry saving, or leave and lose those edits.',
  'confirm.signOut':
    'You have saved offline draft work on this device that has not been queued or sent. Signing out will discard those local drafts and photos. Sign out anyway?',
  'shell.skip': 'Skip to main content',
  'shell.demo': 'Synthetic demonstration · no live sponsor response · photos are not AQI measurements',
  'shell.tagline': 'Field evidence. Accountable response.',
  'shell.accountSecurity': 'Account security',
  'shell.connected': 'Connected',
  'shell.offline': 'Offline',
  'shell.pending': '{n} pending',
  'shell.signOut': 'Sign out',
  'shell.openConsole': 'Open console workspace',
  'shell.noMembership': 'No operational membership',
  'shell.reauth': 'Reauthenticate if needed',
  'shell.signInAuthor': 'Sign in as the original author',
  'shell.offlineNotice':
    'Local field capture remains available after preparation. Server receipts and final reviewer decisions require connectivity.',
  'shell.prepareFailed': 'Signed in. Field preparation could not finish; retry while connected.',
  'shell.pendingSignOut':
    'Pending evidence remains on this device. Sync it before signing out; it will not be transferred to another actor.',
  'shell.prepared':
    'Offline shell, configuration and allowed tasks prepared. Browser data clearing can still remove unsent work.',
  'nav.field': 'Field workspace',
  'nav.report': 'Report',
  'nav.reports': 'My reports',
  'nav.sync': 'Sync',
  'nav.help': 'Help',
  'footer.privacy': 'Privacy',
  'footer.help': 'Help & safe capture',
  'language.label': 'Language',
  'language.draftTitle': 'Draft – review pending',
  'language.draftNotice':
    'Odia text is a draft and has not been reviewed by a fluent speaker. Use English if anything is unclear.',
  'language.useEnglish': 'Switch to English',
  'page.back': 'My workspace',
  'help.title': 'Help for safe field work',
  'privacy.title': 'Privacy & evidence boundaries',
  'page.sub': 'Cached guidance · English baseline · synthetic demonstration',
  'help.safeTitle': 'Only capture when safe',
  'help.safeText':
    'Stay away from active haul roads and restricted property. Do not use SHIELD while driving or photograph drivers closely. A photo is optional; choose no photo whenever capture is unsafe.',
  'help.permissionTitle': 'Location or camera permission denied?',
  'help.permissionText':
    'Choose gallery or no photo. Enter a landmark if GPS is unavailable or inaccurate. Keep the uncertainty visible; do not invent coordinates.',
  'help.prepareTitle': 'Prepare before leaving connectivity',
  'help.prepareText':
    'Sign in online and choose Prepare for field. Wait for offline readiness. Assigned tasks are cached with a freshness time. Reconnect and use Sync now to send saved work.',
  'help.pendingTitle': 'Pending, rejected or expired sign-in',
  'help.pendingText':
    'Check each item in Sync. A received report can still have a waiting photo. Replace rejected images on the receipt. If sign-in expires, authenticate as the original author; drafts remain on the device. Stale task decisions need refresh and deliberate reconciliation.',
  'help.storageTitle': 'Storage full or interrupted work',
  'help.storageText':
    'Do not clear browser data while work is unsent. Remove an optional photo or free unrelated space and retry. A cannot-save warning means no local receipt was committed. Signing out is blocked while queued work remains to prevent accidental actor handover.',
  'help.assistTitle': 'Need assistance?',
  'help.assistText':
    'Ask the person who supplied your invited demo account. This demonstration has no public helpdesk or automatic emergency response. English labels are tested; reviewed Odia is a pilot requirement.',
  'help.privacyLink': 'Read privacy notice',
  'privacy.factsTitle': 'Only the facts needed for a response',
  'privacy.factsText':
    'SHIELD stores an event category, observation time, a location or landmark, optional note and optional photos. Name, phone, health histories and Aadhaar are not part of the report form.',
  'privacy.whoTitle': 'Who can see what',
  'privacy.whoText':
    'Reporters see their own receipts. Assigned staff receive permitted task facts. Reviewers see their authorized site. Private photos are served through short-lived, session-authorized links. Admin status does not grant closure authority.',
  'privacy.savedTitle': 'Saved here is different from received',
  'privacy.savedText':
    'A local save is stored on this device, not a notification to an authority. Browser data clearing, eviction or device loss can remove unsent records. This demo uses single-actor device access; local storage is not protection against a compromised device.',
  'privacy.demoTitle': 'Demonstration data and claims',
  'privacy.demoText':
    'All demo sites and accounts are fictional. No sponsor is claimed to be operating a live response. Photos guide inspection; they do not establish AQI, legal violations or health outcomes. Reviewed Odia and a real privacy/retention/grievance process are pilot gates.',
  'privacy.helpLink': 'Open safe-capture help',
} as const;

export type MessageKey = keyof typeof english;

/** Status, category and evidence vocabulary shown as tags. English is the tested source. */
export const statusLabels = {
  report_received: 'Report received',
  review_recorded: 'Human review recorded',
  inspection_assigned: 'Inspection assigned',
  inspection_recorded: 'Visit recorded',
  mitigation_assigned: 'Action assigned',
  mitigation_recorded: 'Action recorded',
  closure_requested: 'Independent review requested',
  closure_approve: 'Reviewed closure recorded',
  closure_request_rework: 'Further work requested',
  case_reopened: 'Reopened for review',
  information_open: 'Waiting for reporter',
  information_answered: 'Answered',
  information_withdrawn: 'Closed without reply',
  information_reply_received: 'Reporter reply received',
  received: 'Received',
  under_review: 'Under review',
  needs_information: 'More information requested',
  assigned: 'Inspection assigned',
  inspected: 'Visit recorded',
  mitigation_pending: 'Action pending',
  closure_review: 'Awaiting independent review',
  closed: 'Closed',
  unsupported: 'Unsupported',
  draft: 'Draft on this device',
  queued: 'Saved on this device. Not received yet.',
  sending: 'Sending',
  blocked: 'Needs attention',
  auth_required: 'Sign-in required',
  quarantined: 'Photo validation pending',
  ready: 'Photo received',
  rejected: 'Photo rejected',
  uploading: 'Photo waiting',
  reserved: 'Photo waiting',
  expired: 'Photo upload expired',
  submitted: 'Submitted',
  accepted: 'Accepted',
  rework: 'Rework requested',
  inspection: 'Inspection',
  mitigation: 'Mitigation',
  dust_event: 'Suspected dust event',
  road_condition: 'Road condition',
  other: 'Other observation',
  landmark: 'Landmark',
  device_gps: 'Device GPS',
  visible_dust_observed: 'Visible dust observed',
  not_observed_during_visit: 'Not observed during visit',
  unable_to_access: 'Unable to access',
  wrong_location: 'Wrong location',
  referred: 'Referred',
  source: 'Source photo',
  inspection_evidence: 'Inspection evidence',
  action_evidence: 'Action evidence',
  road_cleaning_recorded: 'Road cleaning recorded',
  suppression_activity_recorded: 'Suppression activity recorded',
  monitoring_requested: 'Monitoring requested',
  referral_recorded: 'Referral recorded',
  inside_site: 'Inside site corridor',
  buffer_zone: 'Buffer zone',
  outside_site: 'Outside site boundary',
  landmark_only: 'Landmark only',
  unconfigured: 'No boundary configured',
} as const;

export type StatusKey = keyof typeof statusLabels;

// DRAFT Odia. Not reviewed by a fluent speaker; must not be presented as field-ready.
// Product names (SHIELD), GPS, AQI, JPEG/PNG and MB stay in Latin script.
export const odia: Partial<Record<MessageKey, string>> = {
  'report.title': 'ଧୂଳି ରିପୋର୍ଟ କରନ୍ତୁ',
  'report.guidance': 'ଏକ ସନ୍ଦିଗ୍ଧ ପର୍ଯ୍ୟବେକ୍ଷଣ ରେକର୍ଡ କରନ୍ତୁ। କେବଳ ସୁରକ୍ଷିତ ଥିଲେ ହିଁ ଫଟୋ ନିଅନ୍ତୁ।',
  'report.category': 'ବର୍ଗ',
  'report.dust': 'ସନ୍ଦିଗ୍ଧ ଧୂଳି ଘଟଣା',
  'report.road': 'ରାସ୍ତାର ଅବସ୍ଥା',
  'report.other': 'ଅନ୍ୟ ପର୍ଯ୍ୟବେକ୍ଷଣ',
  'report.observed': 'ଦେଖିବା ସମୟ',
  'report.where': 'ଆପଣ ଏହା କେଉଁଠି ଦେଖିଲେ?',
  'report.locationFallback': 'GPS ଅନୁମତି ନ ମିଳିଲେ କିମ୍ବା ଠିକ୍ ନ ଥିଲେ ଏକ ପରିଚିତ ସ୍ଥାନ ଲେଖନ୍ତୁ।',
  'report.landmark': 'ପରିଚିତ ସ୍ଥାନ (ଲ୍ୟାଣ୍ଡମାର୍କ)',
  'report.landmarkRequired': 'GPS ନ ଥିଲେ ଆବଶ୍ୟକ',
  'report.landmarkExample': 'ଯେପରି, ସାମୁଦାୟିକ ଭବନ ପାଖ ରାସ୍ତା ଛକ',
  'report.note': 'ଆପଣ କ’ଣ ଦେଖିଲେ?',
  'report.required': 'ଆବଶ୍ୟକ',
  'report.optional': 'ଇଚ୍ଛାଧୀନ',
  'report.conditionalProof': 'ଫଟୋ ନ ଦେଲେ ଆବଶ୍ୟକ',
  'report.limits': 'ଏହା କେବଳ ଏକ ପର୍ଯ୍ୟବେକ୍ଷଣ ରେକର୍ଡ କରେ; ଏହା ଧୂଳି ପରିମାଣର ମାପ କିମ୍ବା କାହା ବିରୁଦ୍ଧରେ ଅଭିଯୋଗ ନୁହେଁ।',
  'report.privacy': 'କ’ଣ ସଂଗ୍ରହ କରାଯାଏ ଏବଂ କିଏ ଦେଖିପାରନ୍ତି',
  'report.recovering': 'ସେଭ୍ ହୋଇଥିବା ସ୍ଥାନୀୟ ଡ୍ରାଫ୍ଟ ଫେରାଇ ଅଣାଯାଉଛି…',
  'report.savingEdits': 'ଡ୍ରାଫ୍ଟର ପରିବର୍ତ୍ତନ ଏହି ଡିଭାଇସରେ ସେଭ୍ ହେଉଛି…',
  'report.saving': 'ଏହି ଡିଭାଇସରେ ସେଭ୍ ହେଉଛି…',
  'report.photoStage': '୧ · ଫଟୋ କିମ୍ବା ଛାଡନ୍ତୁ',
  'report.factsStage': '୨ · ତଥ୍ୟ ନିଶ୍ଚିତ କରନ୍ତୁ',
  'report.receiptStage': '୩ · ସ୍ଥାନୀୟ ରସିଦ',
  'report.stages': 'ରିପୋର୍ଟର ପର୍ଯ୍ୟାୟ',
  'report.site': 'ରିପୋର୍ଟ କରୁଥିବା ସାଇଟ୍',
  'report.gpsLocation': 'ଡିଭାଇସର ଆନୁମାନିକ ସ୍ଥାନ ±{m} ମିଟର। ଉତ୍ସ: GPS।',
  'report.siteInactive':
    'ଏହି ସେଭ୍ ହୋଇଥିବା ଡ୍ରାଫ୍ଟଟି ଏପରି ଏକ ସାଇଟର, ଯେଉଁଠି ଆପଣଙ୍କ ରିପୋର୍ଟ କରିବା ଅନୁମତି ଆଉ ସକ୍ରିୟ ନାହିଁ। ଡ୍ରାଫ୍ଟଟି ରଖନ୍ତୁ ଏବଂ ଆପଣଙ୍କ ସମନ୍ୱୟକାରୀଙ୍କୁ ଯୋଗାଯୋଗ କରନ୍ତୁ।',
  'geo.inside': 'ସାଇଟ୍ କରିଡର ସୀମା ଭିତରେ।',
  'geo.buffer': 'ସାଇଟର ବଫର୍ ଅଞ୍ଚଳ ଭିତରେ (କରିଡରଠାରୁ ପ୍ରାୟ {m} ମିଟର)।',
  'geo.outside': 'ନିର୍ଦ୍ଧାରିତ ସାଇଟ୍ ସୀମା ବାହାରେ (ପ୍ରାୟ {m} ମିଟର ଦୂରରେ) — ରିପୋର୍ଟ ତଥାପି ଗ୍ରହଣ ହେବ ଏବଂ ସମୀକ୍ଷା ପାଇଁ ଚିହ୍ନିତ ହେବ।',
  'capture.choose': 'କ୍ୟାମେରା କିମ୍ବା ଗ୍ୟାଲେରି',
  'capture.title': 'ଫଟୋ ସାହାଯ୍ୟ କରେ। ଆପଣଙ୍କ ସୁରକ୍ଷା ପ୍ରଥମ।',
  'capture.limits': 'କ୍ୟାମେରା କିମ୍ବା ଗ୍ୟାଲେରି ବ୍ୟବହାର କରନ୍ତୁ, କିମ୍ବା ଫଟୋ ବିନା ଆଗକୁ ବଢନ୍ତୁ। ସର୍ବାଧିକ ୩ଟି JPEG/PNG ଛବି, ପ୍ରତ୍ୟେକ ସର୍ବାଧିକ 5 MB।',
  'photo.remove': 'ହଟାନ୍ତୁ',
  'photo.removeLabel': 'ଫଟୋ {n} ହଟାନ୍ତୁ',
  'photo.preview': 'ସ୍ଥାନୀୟ ପ୍ରମାଣର ପୂର୍ବାବଲୋକନ',
  'action.continue': 'ଆଗକୁ ବଢନ୍ତୁ',
  'action.skipPhoto': 'ଫଟୋ ନାହିଁ / ଫଟୋ ନେବା ସୁରକ୍ଷିତ ନୁହେଁ',
  'action.saveReport': 'ଏହି ଡିଭାଇସରେ ରିପୋର୍ଟ ସେଭ୍ କରନ୍ତୁ',
  'action.sync': 'ବର୍ତ୍ତମାନ ସିଙ୍କ୍ କରନ୍ତୁ',
  'action.gps': 'GPS ବ୍ୟବହାର କରନ୍ତୁ',
  'action.removeLocation': 'ସ୍ଥାନ ହଟାନ୍ତୁ',
  'action.backPhoto': 'ଫଟୋକୁ ଫେରନ୍ତୁ',
  'action.refresh': 'ରିଫ୍ରେଶ୍ କରନ୍ତୁ',
  'action.refreshing': 'ରିଫ୍ରେଶ୍ ହେଉଛି…',
  'action.preparing': 'ପ୍ରସ୍ତୁତ ହେଉଛି…',
  'action.continueEditing': 'ସମ୍ପାଦନା ଜାରି ରଖନ୍ତୁ',
  'action.refreshDisposition': 'ସ୍ଥିତି ରିଫ୍ରେଶ୍ କରନ୍ତୁ',
  'common.notYet': 'ଏଯାଏଁ ନୁହେଁ',
  'common.none': 'କିଛି ନାହିଁ',
  'common.notAvailable': 'ଉପଲବ୍ଧ ନାହିଁ',
  'common.unknown': 'ଅଜଣା',
  'receipt.locationCorrected': 'ଜଣେ ସମୀକ୍ଷକ ସ୍ଥାନ ପାଇଁ ଏକ ପୃଥକ ସଂଶୋଧନ ରେକର୍ଡ କରିଛନ୍ତି। ଆପଣ ପ୍ରଥମେ ଦେଇଥିବା ସ୍ଥାନ ଏବଂ ଏହାର ସଠିକତା ଅପରିବର୍ତ୍ତିତ ରହିଛି।',
  'receipt.local': 'ଏହି ଡିଭାଇସରେ ସେଭ୍ ହୋଇଛି',
  'receipt.received': 'ରିପୋର୍ଟ ମିଳିଛି',
  'receipt.waiting': 'ଏଯାଏଁ ପହଞ୍ଚିନାହିଁ। ପୁଣି ସଂଯୋଗ କରି "ବର୍ତ୍ତମାନ ସିଙ୍କ୍ କରନ୍ତୁ" ବ୍ୟବହାର କରନ୍ତୁ।',
  'receipt.partial': 'ମୂଳ ତଥ୍ୟ ଗ୍ରହଣ ହୋଇଛି। ଫଟୋ ଏବଂ କେସର ସ୍ଥିତି ଅଲଗା ଭାବେ ଦେଖାଯାଏ।',
  'receipt.loading': 'ଆପଣଙ୍କ ରସିଦ ଲୋଡ୍ ହେଉଛି…',
  'receipt.unavailable': 'ରସିଦ ଉପଲବ୍ଧ ନାହିଁ',
  'receipt.unavailableText': 'ଏହି ରସିଦ ଆପଣଙ୍କ ଅନୁମତିପ୍ରାପ୍ତ ସ୍ଥାନୀୟ ରେକର୍ଡରେ ନାହିଁ। ସଂଯୁକ୍ତ ଥିବାବେଳେ "ମୋର ରିପୋର୍ଟ" ରିଫ୍ରେଶ୍ କରନ୍ତୁ।',
  'receipt.draftTitle': 'ଏହି ଡିଭାଇସରେ ଡ୍ରାଫ୍ଟ',
  'receipt.draftSub': 'ପଠାଇବା ପୂର୍ବରୁ ସମ୍ପାଦନା ଜାରି ରଖି ଏହି ଡ୍ରାଫ୍ଟ ସେଭ୍ କରନ୍ତୁ।',
  'receipt.observed': 'ଦେଖିବା ସମୟ',
  'receipt.serverReceived': 'ସର୍ଭରରେ ମିଳିବା ସମୟ',
  'receipt.notReceived': 'ଏଯାଏଁ ପହଞ୍ଚିନାହିଁ',
  'receipt.delivery': 'ପଠାଇବା ସ୍ଥିତି',
  'receipt.localOnly': 'କେବଳ ଏହି ଡିଭାଇସରେ',
  'receipt.disposition': 'କେସର ସ୍ଥିତି',
  'receipt.reviewPending': 'ମିଳିଛି; ସମୀକ୍ଷା ବାକି ଅଛି',
  'receipt.noCase': 'ଏଯାଏଁ ସର୍ଭରରେ କେସ୍ ନାହିଁ',
  'receipt.closureNote': 'ସମୀକ୍ଷା ପରେ କେସ୍ ବନ୍ଦ ହେବାର ଅର୍ଥ ନୁହେଁ ଯେ ବାୟୁ ସୁରକ୍ଷିତ।',
  'receipt.noNote': 'କୌଣସି ଅତିରିକ୍ତ ଟିପ୍ପଣୀ ନାହିଁ।',
  'receipt.history': 'ରିପୋର୍ଟର ଇତିହାସ',
  'receipt.photos': 'ଫଟୋ',
  'receipt.noPhoto': 'କୌଣସି ଫଟୋ ଦିଆଯାଇନାହିଁ। ମୂଳ ଫଟୋ ଇଚ୍ଛାଧୀନ।',
  'receipt.replacePhotos': 'ପ୍ରତ୍ୟାଖ୍ୟାତ କିମ୍ବା ସମୟ ସମାପ୍ତ ଫଟୋ ବଦଳାନ୍ତୁ',
  'receipt.savingPhotos': 'ବଦଳ ଫଟୋ ସେଭ୍ ହେଉଛି…',
  'receipt.private': 'ବ୍ୟକ୍ତିଗତ ରସିଦ · ଶେଷ ରିଫ୍ରେଶ୍ {when}।',
  'receipt.deliveryHelp': 'ପଠାଇବା ବିଷୟରେ ସହାୟତା',
  'reports.sub': 'ଆପଣଙ୍କ ନିଜ ସ୍ଥାନୀୟ ରେକର୍ଡ ଏବଂ ଅନୁମତିପ୍ରାପ୍ତ ସର୍ଭର ସ୍ଥିତି।',
  'reports.empty': 'ଏଯାଏଁ କୌଣସି ରିପୋର୍ଟ ନାହିଁ',
  'reports.emptyText': 'ସୁରକ୍ଷିତ ଥିଲେ ଏକ ପର୍ଯ୍ୟବେକ୍ଷଣ ରେକର୍ଡ କରନ୍ତୁ।',
  'reports.gpsOnly': 'ଆନୁମାନିକ GPS ପର୍ଯ୍ୟବେକ୍ଷଣ',
  'reports.receipt': 'ରସିଦ {id}',
  'reports.localPhoto': '{n}ଟି ସ୍ଥାନୀୟ ଫଟୋ',
  'reports.localPhotos': '{n}ଟି ସ୍ଥାନୀୟ ଫଟୋ',
  'reports.noPhoto': 'କୌଣସି ଫଟୋ ଦିଆଯାଇନାହିଁ',
  'reports.replyNeeded': 'ଉତ୍ତର ଆବଶ୍ୟକ',
  'info.title': 'ସମୀକ୍ଷକଙ୍କ ପ୍ରଶ୍ନ',
  'info.asked': 'ପଚରାଯାଇଛି {when}',
  'info.answered': 'ଆପଣଙ୍କ ଉତ୍ତର {when} ରେ ମିଳିଛି: “{reply}”। କେସ୍ ପୁଣି ସମୀକ୍ଷାଧୀନ ଅଛି।',
  'info.withdrawn': 'ସମୀକ୍ଷକ ଉତ୍ତର ବିନା ନିଷ୍ପତ୍ତି ରେକର୍ଡ କରିଛନ୍ତି। କୌଣସି କାର୍ଯ୍ୟ ଆବଶ୍ୟକ ନାହିଁ।',
  'info.reply': 'ଆପଣଙ୍କ ଉତ୍ତର',
  'info.help':
    'କେବଳ ଯାହା ଆପଣ ଜାଣନ୍ତି ତାହା ଉତ୍ତର ଦିଅନ୍ତୁ। ନାମ, ଫୋନ୍ ନମ୍ବର କିମ୍ବା ସ୍ୱାସ୍ଥ୍ୟ ବିବରଣୀ ଯୋଡନ୍ତୁ ନାହିଁ। ଉତ୍ତର ପଠାଇବାକୁ ସଂଯୋଗ ଆବଶ୍ୟକ; ପରେ ପଠାଇବା ପାଇଁ ଏହା ସେଭ୍ ହୁଏ ନାହିଁ।',
  'info.empty': 'ପଠାଇବା ପୂର୍ବରୁ ଏକ ଉତ୍ତର ଲେଖନ୍ତୁ।',
  'info.retry': 'ଆପଣଙ୍କ ଉତ୍ତର ଏଠାରେ ଅଛି; ସଂଯୁକ୍ତ ହେଲେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
  'info.sending': 'ପଠାଯାଉଛି…',
  'info.send': 'ଉତ୍ତର ପଠାନ୍ତୁ',
  'info.connect': 'ଉତ୍ତର ପଠାଇବାକୁ ସଂଯୋଗ କରନ୍ତୁ',
  'info.refresh': 'ଉତ୍ତର ଏବେ ବି ଆବଶ୍ୟକ କି ନାହିଁ ଜାଣିବାକୁ ସ୍ଥିତି ରିଫ୍ରେଶ୍ କରନ୍ତୁ।',
  'info.sentRefreshPending': 'ଆପଣଙ୍କ ଉତ୍ତର ମିଳିଛି। ଏହି ପୃଷ୍ଠା ଅପଡେଟ୍ କରିବାକୁ ସ୍ଥିତି ରିଫ୍ରେଶ୍ କରନ୍ତୁ।',
  'draft.saved': 'ଡ୍ରାଫ୍ଟ ଏହି ଡିଭାଇସରେ ସେଭ୍ ହୋଇଛି। ଏଯାଏଁ ପହଞ୍ଚିନାହିଁ।',
  'error.quota':
    'ଏହି ଡିଭାଇସରେ ସେଭ୍ ହୋଇପାରିଲା ନାହିଁ। ଏହି ପୃଷ୍ଠା ଖୋଲା ରଖନ୍ତୁ, ଏକ ଇଚ୍ଛାଧୀନ ଫଟୋ ହଟାନ୍ତୁ କିମ୍ବା ସ୍ଥାନ ଖାଲି କରନ୍ତୁ, ଏବଂ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
  'error.location': 'ସ୍ଥାନ ମିଳିପାରିଲା ନାହିଁ। ଏକ ପରିଚିତ ସ୍ଥାନ ଲେଖନ୍ତୁ କିମ୍ବା ଜଣାଶୁଣା ଆନୁମାନିକ ସ୍ଥାନ ସହ ଆଗକୁ ବଢନ୍ତୁ।',
  'error.requiredLocation': 'ଏକ ପରିଚିତ ସ୍ଥାନ କିମ୍ବା ବ୍ୟବହାରଯୋଗ୍ୟ ସ୍ଥାନ ଯୋଡନ୍ତୁ।',
  'error.photos': 'ସର୍ବାଧିକ ତିନୋଟି ଖାଲି ନଥିବା JPEG/PNG ଛବି ବ୍ୟବହାର କରନ୍ତୁ, ପ୍ରତ୍ୟେକ ସର୍ବାଧିକ 5 MB। ଆପଣ ଫଟୋ ବିନା ଆଗକୁ ବଢିପାରିବେ।',
  'error.fields': 'ବର୍ଗ, ପରିଚିତ ସ୍ଥାନ (ସର୍ବାଧିକ ୫୦୦ ଅକ୍ଷର) ଏବଂ ଟିପ୍ପଣୀ (ସର୍ବାଧିକ ୨,୦୦୦ ଅକ୍ଷର) ଯାଞ୍ଚ କରନ୍ତୁ।',
  'error.time': 'ଦେଖିବା ସମୟ ଯାଞ୍ଚ କରନ୍ତୁ। ଏହା ଭବିଷ୍ୟତରେ ଏକ ଦିନରୁ ଅଧିକ ହୋଇପାରିବ ନାହିଁ।',
  'error.observedInvalid': 'ଦେଖିବାର ଏକ ସଠିକ୍ ତାରିଖ ଓ ସମୟ ଲେଖନ୍ତୁ।',
  'error.owner': 'ପରିବର୍ତ୍ତନ କରିବା ପୂର୍ବରୁ ସେଭ୍ ହୋଇଥିବା ରେକର୍ଡକୁ ଏହାର ମୂଳ ଲେଖକ ଭାବେ ଖୋଲନ୍ତୁ।',
  'error.alreadySaved': 'ଏହି ରିପୋର୍ଟ ପଠାଇବା ପାଇଁ ପୂର୍ବରୁ ସେଭ୍ ହୋଇସାରିଛି। ଯାଞ୍ଚ କରିବାକୁ ଏହାର ରସିଦ ଖୋଲନ୍ତୁ।',
  'error.shell': 'ଅଫଲାଇନ୍ ପ୍ରସ୍ତୁତି ସମ୍ପୂର୍ଣ୍ଣ ହୋଇପାରିଲା ନାହିଁ। ସଂଯୋଗ ରଖନ୍ତୁ ଏବଂ "କ୍ଷେତ୍ର ପାଇଁ ପ୍ରସ୍ତୁତ କରନ୍ତୁ" ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
  'error.storage': 'ଡିଭାଇସ୍ ଷ୍ଟୋରେଜ୍ ଖୋଲିପାରିଲା ନାହିଁ। ଏହି ପୃଷ୍ଠା ଖୋଲା ରଖନ୍ତୁ ଏବଂ ପୁଣି ଚେଷ୍ଟା କରିବା ପୂର୍ବରୁ ବ୍ରାଉଜର୍ ଷ୍ଟୋରେଜ୍ ଅନୁମତି ଫେରାନ୍ତୁ।',
  'error.reportAccess': 'ଏହି ସାଇଟ୍ ପାଇଁ ଆପଣଙ୍କ ରିପୋର୍ଟ କରିବା ଅନୁମତି ଆଉ ସକ୍ରିୟ ନାହିଁ। ଡ୍ରାଫ୍ଟଟି ରଖନ୍ତୁ ଏବଂ ଆପଣଙ୍କ ସମନ୍ୱୟକାରୀଙ୍କୁ ଯୋଗାଯୋଗ କରନ୍ତୁ।',
  'error.siteSwitch': 'ସାଇଟ୍ ବଦଳାଇବା ପୂର୍ବରୁ ସଂଯୋଗ କରି ଏହି ସାଇଟ୍ ପ୍ରସ୍ତୁତ କରନ୍ତୁ।',
  'error.signingOut': 'ସାଇନ୍ ଆଉଟ୍ ହେଉଛି। ଏହି ପରିବର୍ତ୍ତନ ଏହି ଡିଭାଇସରେ ସେଭ୍ ହୋଇନାହିଁ।',
  'error.signedOutChange': 'ଆପଣ ଏହି ଡିଭାଇସରେ ସାଇନ୍ ଆଉଟ୍ ହୋଇଛନ୍ତି। ଏହି ପରିବର୍ତ୍ତନ ସେଭ୍ ହୋଇନାହିଁ।',
  'error.signedOutPrepare': 'ଆପଣ ଏହି ଡିଭାଇସରେ ସାଇନ୍ ଆଉଟ୍ ହୋଇଛନ୍ତି। କ୍ଷେତ୍ର ତଥ୍ୟ ପ୍ରସ୍ତୁତ କରିବାକୁ ପୁଣି ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।',
  'error.signedOutSend': 'ଆପଣ ଏହି ଡିଭାଇସରେ ସାଇନ୍ ଆଉଟ୍ ହୋଇଛନ୍ତି। ଏହି ରେକର୍ଡ ପଠାଇବାକୁ ପୁଣି ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।',
  'error.signedOutRefresh': 'ଆପଣ ଏହି ଡିଭାଇସରେ ସାଇନ୍ ଆଉଟ୍ ହୋଇଛନ୍ତି। ଆପଣଙ୍କ ରିପୋର୍ଟ ରିଫ୍ରେଶ୍ କରିବାକୁ ପୁଣି ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।',
  'error.originalAuthor': 'ଏହି ରେକର୍ଡ ପଠାଇବାକୁ ମୂଳ ଲେଖକ ଭାବେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।',
  'error.photoExpired': 'ଫଟୋ ଅପଲୋଡ୍ ସମୟ ସମାପ୍ତ ହୋଇଛି। ଏହାକୁ ବଦଳାନ୍ତୁ; ସେଭ୍ ହୋଇଥିବା ରିପୋର୍ଟ କିମ୍ବା କାର୍ଯ୍ୟର ଅଭିପ୍ରାୟ ରହିଛି।',
  'error.photoRejectedTask': 'ଫଟୋ ପ୍ରତ୍ୟାଖ୍ୟାତ ହୋଇଛି। ଏହାକୁ ବଦଳାନ୍ତୁ; ରିପୋର୍ଟ କିମ୍ବା କାର୍ଯ୍ୟର ଅଭିପ୍ରାୟ ରହିଛି।',
  'error.photoRejected': 'ଫଟୋ ପ୍ରତ୍ୟାଖ୍ୟାତ ହୋଇଛି। ଏହାକୁ ବଦଳାନ୍ତୁ; ରିପୋର୍ଟ ରହିଛି।',
  'error.photoPending': 'ରିପୋର୍ଟ ମିଳିଛି; ଫଟୋ ଯାଞ୍ଚ ଏବେ ବି ବାକି ଅଛି। କିଛି ସମୟ ପରେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
  'error.taskRole': 'ଏହି ପ୍ରକାରର କାର୍ଯ୍ୟ ଆପଣଙ୍କ ବର୍ତ୍ତମାନ ସାଇଟ୍ ଭୂମିକାକୁ ଦିଆଯାଇନାହିଁ।',
  'error.taskIntentExists': 'ଏହି କାର୍ଯ୍ୟ ସଂସ୍କରଣ ପାଇଁ ପୂର୍ବରୁ ଅଭିପ୍ରାୟ ସେଭ୍ ହୋଇଛି। ଆଉ ଏକ ନିର୍ଦ୍ଦେଶ ତିଆରି କରିବା ପୂର୍ବରୁ ଯାଞ୍ଚ ପାଇଁ ସିଙ୍କ୍ ଖୋଲନ୍ତୁ।',
  'error.sourceUnavailable': 'ଏହି ଲେଖକଙ୍କ ପାଇଁ ସେଭ୍ ହୋଇଥିବା ମୂଳ ରେକର୍ଡ ଉପଲବ୍ଧ ନାହିଁ। ଏହି କାର୍ଯ୍ୟଟି ରଖନ୍ତୁ ଏବଂ ମେଳ କରନ୍ତୁ।',
  'error.receiptOwner': 'ଏକ ସ୍ଥାନୀୟ ରସିଦ ID ଅନ୍ୟ ଲେଖକଙ୍କର। ଏହାର ରେକର୍ଡ ରଖାଯାଇଛି।',
  'error.replaceProof': 'କେବଳ ପ୍ରଥମ ଗ୍ରହଣଯୋଗ୍ୟ ଫଳାଫଳ ଅପେକ୍ଷାରେ ଥିବା ପ୍ରତ୍ୟାଖ୍ୟାତ କିମ୍ବା ସମୟ ସମାପ୍ତ ପ୍ରମାଣ ବଦଳାଯାଇପାରିବ।',
  'error.replaceProofReason': 'ବଦଳ ପ୍ରମାଣ ଦିଅନ୍ତୁ କିମ୍ବା ସେଭ୍ ହୋଇଥିବା ବ୍ୟତିକ୍ରମ କାରଣ ରଖନ୍ତୁ।',
  'error.ownTaskIntent': 'ଆପଣଙ୍କ ନିଜର ସେଭ୍ ହୋଇଥିବା କାର୍ଯ୍ୟ ଅଭିପ୍ରାୟ ଖୋଲନ୍ତୁ।',
  'error.taskMayExist':
    'ସର୍ଭରରେ ଏହି ଫଳାଫଳ ପୂର୍ବରୁ ଥାଇପାରେ। ସେଭ୍ ହୋଇଥିବା ନିର୍ଦ୍ଦେଶ ରଖନ୍ତୁ ଏବଂ ଆଉ ଏକ ଫଳାଫଳ ତିଆରି କରିବା ପୂର୍ବରୁ ବର୍ତ୍ତମାନ କାର୍ଯ୍ୟର ସମାଧାନ ପାଇଁ ସମୀକ୍ଷକଙ୍କୁ କୁହନ୍ତୁ।',
  'error.reconcileOnly': 'କେବଳ ଗ୍ରହଣ ହୋଇନଥିବା, ଅଟକିଥିବା କାର୍ଯ୍ୟ ଅଭିପ୍ରାୟକୁ ଜାଣିଶୁଣି ମେଳ କରାଯାଇପାରିବ।',
  'error.closureNotPending': 'ଏହି କେସ୍ ଏବେ ସମୀକ୍ଷା ଅନୁରୋଧ ଅପେକ୍ଷାରେ ନାହିଁ।',
  'error.differentActor': 'ଏହି ଡିଭାଇସରେ ଅନ୍ୟ ଜଣଙ୍କର ବାକି ପ୍ରମାଣ ଅଛି। ମୂଳ ଲେଖକ ଭାବେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।',
  'help.safeCapture': 'ସୁରକ୍ଷିତ ଫଟୋ ଏବଂ ପୁନରୁଦ୍ଧାର ସହାୟତା',
  'sync.title': 'ସିଙ୍କ୍ କେନ୍ଦ୍ର',
  'sync.sub': 'ସର୍ଭର ଗ୍ରହଣ ନିଶ୍ଚିତ ନକରିବା ପର୍ଯ୍ୟନ୍ତ ସ୍ଥାନୀୟ କାମ ଏହି ଡିଭାଇସରେ ରହେ।',
  'sync.pending': '{n}ଟି କାର୍ଯ୍ୟ ବାକି ଅଛି',
  'sync.last': 'ଶେଷ ସଫଳ ସିଙ୍କ୍: {when}',
  'sync.oldest': 'ସବୁଠାରୁ ପୁରୁଣା ଅପେକ୍ଷାରତ: {when}',
  'sync.syncing': 'ସିଙ୍କ୍ ହେଉଛି…',
  'sync.source': 'ମୂଳ ପର୍ଯ୍ୟବେକ୍ଷଣ',
  'sync.result': 'କାର୍ଯ୍ୟର ଫଳାଫଳ / ସମୀକ୍ଷା ଅନୁରୋଧ',
  'sync.saved': 'ସେଭ୍ ହୋଇଛି {when} · ପ୍ରୟାସ {n}',
  'sync.replaceProof': 'ପ୍ରତ୍ୟାଖ୍ୟାତ କିମ୍ବା ସମୟ ସମାପ୍ତ କାର୍ଯ୍ୟ ପ୍ରମାଣ ବଦଳାନ୍ତୁ',
  'sync.reconcile': 'ସେଭ୍ ହୋଇଥିବା କାର୍ଯ୍ୟ ଅଭିପ୍ରାୟ ସମୀକ୍ଷା କରି ସଂଶୋଧନ କରନ୍ତୁ',
  'sync.reconcileClosure': 'କେସ୍ ସଂସ୍କରଣ ରିଫ୍ରେଶ୍ କରି ସମୀକ୍ଷା ଅନୁରୋଧ ପୁଣି ପଠାନ୍ତୁ',
  'sync.closureException': 'ବ୍ୟତିକ୍ରମ କାରଣ (ପ୍ରମାଣ ଫଟୋ ନଥିଲେ ଆବଶ୍ୟକ)',
  'sync.paused': 'ସ୍ୱୟଂଚାଳିତ ପଠାଇବା ବନ୍ଦ ଅଛି। ମୂଳ ଲେଖକ ଭାବେ ସାଇନ୍ ଇନ୍ କରି "ବର୍ତ୍ତମାନ ସିଙ୍କ୍ କରନ୍ତୁ" ବ୍ୟବହାର କରନ୍ତୁ।',
  'sync.resultReceived': 'ଫଳାଫଳ ମିଳିଛି। ଏହାର ଅଲଗା ସମୀକ୍ଷା ଅନୁରୋଧ ଏବେ ବି ବାକି ଥାଇପାରେ।',
  'sync.inspect': 'ସେଭ୍ ହୋଇଥିବା କାମ ଦେଖନ୍ତୁ',
  'sync.blocked':
    'ବର୍ତ୍ତମାନର ତଥ୍ୟ ରିଫ୍ରେଶ୍ କରି ଆପଣଙ୍କ ସ୍ଥାନୀୟ ଅଭିପ୍ରାୟ ସହ ତୁଳନା କରନ୍ତୁ। ଏହି ନିର୍ଦ୍ଦେଶ ରଖାଯାଇଛି; ଏହା ସ୍ୱୟଂଚାଳିତ ଭାବେ ବଦଳେ ନାହିଁ କିମ୍ବା ଅନ୍ୟକୁ ଦିଆଯାଏ ନାହିଁ।',
  'sync.empty': 'କୌଣସି ଅପେକ୍ଷାରତ କାର୍ଯ୍ୟ ନାହିଁ',
  'sync.emptyText': 'ଆପଣଙ୍କ ପରବର୍ତ୍ତୀ ସ୍ଥାନୀୟ ରିପୋର୍ଟ କିମ୍ବା ଫଳାଫଳ ପହଞ୍ଚିବା ପର୍ଯ୍ୟନ୍ତ ଏଠାରେ ଦେଖାଯିବ।',
  'sync.prepare': 'ଶେଲ୍, କନଫିଗରେସନ୍ ଏବଂ କାର୍ଯ୍ୟ ପ୍ରସ୍ତୁତ କରନ୍ତୁ',
  'sync.keep':
    'ରେକର୍ଡ ପଠାଯାଇନଥିବା ବେଳେ ଏହି ଡିଭାଇସର ବ୍ରାଉଜର୍ ଡାଟା ରଖନ୍ତୁ। ପ୍ରଥମ ଲଗଇନ୍ ଏବଂ ସମୀକ୍ଷକଙ୍କ ଅନ୍ତିମ ନିଷ୍ପତ୍ତି ପାଇଁ ସଂଯୋଗ ଆବଶ୍ୟକ।',
  'sync.reauth': 'ମୂଳ ବ୍ୟକ୍ତି ଭାବେ ପୁଣି ସାଇନ୍ ଇନ୍ କରନ୍ତୁ',
  'tasks.title': 'ମୋର କାର୍ଯ୍ୟ',
  'tasks.sub': 'କେବଳ ଦିଆଯାଇଥିବା କାମ। ସଂରକ୍ଷିତ ତଥ୍ୟ ସେମାନଙ୍କ ଶେଷ ରିଫ୍ରେଶ୍ ସମୟ ଦେଖାଏ।',
  'tasks.overdue': 'ସମୟ ପାର ହୋଇଛି',
  'tasks.open': 'ଖୋଲା କାମ',
  'tasks.done': 'ଦାଖଲ ଏବଂ ସମ୍ପୂର୍ଣ୍ଣ',
  'tasks.empty': 'କୌଣସି କାର୍ଯ୍ୟ ଦିଆଯାଇନାହିଁ',
  'tasks.emptyText': 'ଜଣେ ସମୀକ୍ଷକ ଦାୟିତ୍ୱପ୍ରାପ୍ତ ବ୍ୟକ୍ତି ଏବଂ ଶେଷ ସମୟ ସହ ଅନୁମତିପ୍ରାପ୍ତ କାମ ଦେବେ।',
  'tasks.assigned': 'ଦିଆଯାଇଥିବା କ୍ଷେତ୍ର କାର୍ଯ୍ୟ',
  'tasks.due': '{kind} · ଶେଷ ସମୟ {when}',
  'tasks.refreshed': 'ରିଫ୍ରେଶ୍ ହୋଇଛି {when}',
  'task.versionChanged':
    'ସର୍ଭରରେ କାର୍ଯ୍ୟର ତଥ୍ୟ ଅପଡେଟ୍ ହୋଇଛି (v{from} → v{to})। ସେଭ୍ କରିବା ପୂର୍ବରୁ ବର୍ତ୍ତମାନର ନିର୍ଦ୍ଦେଶ ସମୀକ୍ଷା କରନ୍ତୁ।',
  'task.retained': 'ଆପଣଙ୍କ ପୂର୍ବରୁ ସେଭ୍ ହୋଇଥିବା ସଂସ୍କରଣ ରଖାଯାଇଛି। ପୁଣି ସେଭ୍ କରିବା ପୂର୍ବରୁ ବର୍ତ୍ତମାନ କାର୍ଯ୍ୟ ଏବଂ ଏହି ମୂଲ୍ୟଗୁଡିକ ଯାଞ୍ଚ କରନ୍ତୁ।',
  'task.draftError': 'ଏହି କାର୍ଯ୍ୟ ଡ୍ରାଫ୍ଟ ସେଭ୍ ହୋଇପାରିଲା ନାହିଁ। ଏହି ପୃଷ୍ଠା ଖୋଲା ରଖନ୍ତୁ ଏବଂ ଏକ ଇଚ୍ଛାଧୀନ ଫଟୋ ହଟାନ୍ତୁ।',
  'task.timeError': 'ଲେଖାଯାଇଥିବା ତାରିଖ ଓ ସମୟ ଯାଞ୍ଚ କରନ୍ତୁ।',
  'task.noteError': 'ଏକ ପର୍ଯ୍ୟବେକ୍ଷଣ କିମ୍ବା ପଦକ୍ଷେପ ଟିପ୍ପଣୀ ଲେଖନ୍ତୁ।',
  'task.exceptionError': 'ପଦକ୍ଷେପର ପ୍ରମାଣ ଦିଅନ୍ତୁ କିମ୍ବା ସ୍ୱାଧୀନ ସମୀକ୍ଷା ପାଇଁ ବ୍ୟତିକ୍ରମର କାରଣ ବୁଝାନ୍ତୁ।',
  'task.fieldsError': 'ଚିହ୍ନିତ ଘରଗୁଡିକ ଯାଞ୍ଚ କରନ୍ତୁ।',
  'task.photosError': 'ସର୍ବାଧିକ ତିନୋଟି JPEG/PNG ଛବି ବ୍ୟବହାର କରନ୍ତୁ, ପ୍ରତ୍ୟେକ ସର୍ବାଧିକ 5 MB।',
  'task.recovering': 'ସେଭ୍ ହୋଇଥିବା କାର୍ଯ୍ୟ ପରିବର୍ତ୍ତନ ଫେରାଇ ଅଣାଯାଉଛି…',
  'task.unavailable': 'କାର୍ଯ୍ୟ ଉପଲବ୍ଧ ନାହିଁ',
  'task.unavailableText': 'ସଂରକ୍ଷିତ ତଥ୍ୟ ବ୍ୟବହାର କରିବା ପୂର୍ବରୁ ଅନୁମତିପ୍ରାପ୍ତ କାର୍ଯ୍ୟଟିକୁ ଥରେ ଅନଲାଇନରେ ଖୋଲନ୍ତୁ।',
  'task.inspectionTitle': 'ଯାଞ୍ଚ ରେକର୍ଡ କରନ୍ତୁ',
  'task.actionTitle': 'ଅନୁମୋଦିତ ପଦକ୍ଷେପ ରେକର୍ଡ କରନ୍ତୁ',
  'task.uncertainty': 'ସ୍ଥାନ ଅନିଶ୍ଚିତ: ଦିଆଯାଇଥିବା ନିର୍ଦ୍ଦେଶ ବ୍ୟବହାର କରନ୍ତୁ।',
  'task.acknowledge': 'ଅପଡେଟ୍ ହୋଇଥିବା କାର୍ଯ୍ୟ ସ୍ୱୀକାର କରନ୍ତୁ',
  'task.versions': 'କାର୍ଯ୍ୟ v{task} · କେସ୍ v{case}',
  'task.due': 'ଶେଷ ସମୟ {when}',
  'task.approvedAction': 'ଅନୁମୋଦିତ ପଦକ୍ଷେପ:',
  'task.refreshFacts': 'ବର୍ତ୍ତମାନ କାର୍ଯ୍ୟ ତଥ୍ୟ ରିଫ୍ରେଶ୍ କରନ୍ତୁ',
  'task.finding': 'ପରିଦର୍ଶନର ଫଳାଫଳ',
  'task.visitTime': 'ପରିଦର୍ଶନ ସମୟ',
  'task.actionTime': 'ପଦକ୍ଷେପ ସମୟ',
  'task.note': 'ପର୍ଯ୍ୟବେକ୍ଷଣ / ପଦକ୍ଷେପ ଟିପ୍ପଣୀ',
  'task.photos': 'ପ୍ରମାଣ ଫଟୋ',
  'task.photoLimits': 'JPEG/PNG, ସର୍ବାଧିକ 3 × 5 MB',
  'task.photoOrException': ' · ଫଟୋ କିମ୍ବା ବ୍ୟତିକ୍ରମ କାରଣ ଆବଶ୍ୟକ',
  'task.exception': 'ପ୍ରମାଣ ବ୍ୟତିକ୍ରମର କାରଣ',
  'task.visitGps': 'ପରିଦର୍ଶନ GPS',
  'task.optionalParen': '(ଇଚ୍ଛାଧୀନ)',
  'task.visitGpsText': 'ଅଫଲାଇନ୍ ଦାଖଲକୁ ଅଟକାଇ ନ ଦେଇ ରିପୋର୍ଟ ହୋଇଥିବା ସାଇଟ୍ ତୁଳନାରେ କ୍ଷେତ୍ରର ନିକଟତା ରେକର୍ଡ କରନ୍ତୁ।',
  'task.captureGps': 'ପରିଦର୍ଶନ GPS ନିଅନ୍ତୁ',
  'task.visitLocation': 'ପରିଦର୍ଶନ ସ୍ଥାନ ±{m} ମିଟର ରେକର୍ଡ ହୋଇଛି।',
  'task.removeGps': 'ପରିଦର୍ଶନ GPS ହଟାନ୍ତୁ',
  'task.pendingIntent':
    'ଏଠାରେ ସେଭ୍ କଲେ ଏକ ବାକି ସ୍ଥାନୀୟ ଅଭିପ୍ରାୟ ତିଆରି ହୁଏ। କେବଳ ସର୍ଭର ଗ୍ରହଣ କରିଥିବା ଫଳାଫଳ ଦାଖଲ ହୁଏ; ଅଲଗା ଜଣେ ସମୀକ୍ଷକ କେସ୍ ବନ୍ଦ କରିବା ନିଷ୍ପତ୍ତି ନିଅନ୍ତି।',
  'task.notObserved': ' ପରିଦର୍ଶନ ସମୟରେ ଦେଖାନଗଲେ ପୂର୍ବର ଘଟଣା ଅବୈଧ ହୁଏ ନାହିଁ।',
  'task.locked': 'ଏହି କାର୍ଯ୍ୟ ପୂର୍ବରୁ ଦାଖଲ କିମ୍ବା ଗ୍ରହଣ ହୋଇସାରିଛି ଏବଂ ଏହି ଡିଭାଇସରେ ବଦଳାଯାଇପାରିବ ନାହିଁ।',
  'task.save': 'ଏହି ଡିଭାଇସରେ ଫଳାଫଳ ସେଭ୍ କରନ୍ତୁ',
  'ready.storageError': 'ଡିଭାଇସ୍ ଷ୍ଟୋରେଜ୍ ଯାଞ୍ଚ ହୋଇପାରିଲା ନାହିଁ। ପଠାଯାଇନଥିବା କାମ ଏହି ଡିଭାଇସରେ ରଖନ୍ତୁ ଏବଂ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
  'ready.title': 'କ୍ଷେତ୍ର ପ୍ରସ୍ତୁତି',
  'ready.prepared': 'ପ୍ରସ୍ତୁତ',
  'ready.needed': 'ପ୍ରସ୍ତୁତି ଆବଶ୍ୟକ',
  'ready.shell': 'ଅଫଲାଇନ୍ ଶେଲ୍ ଏବଂ କନଫିଗରେସନ୍',
  'ready.shellOk': 'ଏହି ଡିଭାଇସରେ ପ୍ରସ୍ତୁତ',
  'ready.shellNo': 'ବାହାରିବା ପୂର୍ବରୁ ସଂଯୋଗ କରି ପ୍ରସ୍ତୁତ କରନ୍ତୁ',
  'ready.window': 'ଅଫଲାଇନ୍ ବ୍ୟବହାର ସମୟସୀମା',
  'ready.until': '{when} ପର୍ଯ୍ୟନ୍ତ',
  'ready.renew': 'ନବୀକରଣ ପାଇଁ ଅନଲାଇନରେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ',
  'ready.windowText': '{window}। ସର୍ଭରକୁ ପଠାଇବା ପାଇଁ ଏବେ ବି ଏକ ବୈଧ ସେସନ୍ ଆବଶ୍ୟକ।',
  'ready.tasks': 'ସେଭ୍ ହୋଇଥିବା କାର୍ଯ୍ୟ',
  'ready.tasksCount': '{n}ଟି ସଂରକ୍ଷିତ · ଡ୍ୟୁଟି ପୂର୍ବରୁ ରିଫ୍ରେଶ୍ କରନ୍ତୁ',
  'ready.storage': 'ଡିଭାଇସ୍ ଷ୍ଟୋରେଜ୍',
  'ready.headroom': 'ଆନୁମାନିକ {mb} MB ଖାଲି ସ୍ଥାନ',
  'ready.estimateNo': 'ଆକଳନ ଉପଲବ୍ଧ ନାହିଁ',
  'ready.persistYes': 'ସ୍ଥାୟୀ ଷ୍ଟୋରେଜ୍ ଅନୁମତି ମିଳିଛି',
  'ready.persistNo': 'ସ୍ଥାୟୀ ଷ୍ଟୋରେଜ୍ ଅନୁମତି ମିଳିନାହିଁ',
  'ready.persistUnknown': 'ସ୍ଥାୟୀ ଷ୍ଟୋରେଜ୍ ସ୍ଥିତି ଅଜଣା',
  'ready.loss': 'ବ୍ରାଉଜର୍ ଡାଟା ସଫା କଲେ କିମ୍ବା ଏହି ଡିଭାଇସ୍ ହଜିଗଲେ ପଠାଯାଇନଥିବା କାମ ହଟିଯାଇପାରେ।',
  'ready.prepare': 'କ୍ଷେତ୍ର ପାଇଁ ପ୍ରସ୍ତୁତ କରନ୍ତୁ',
  'confirm.unsaved':
    'ଆପଣଙ୍କ ଶେଷ ପରିବର୍ତ୍ତନ ଏହି ଡିଭାଇସରେ ସେଭ୍ ହୋଇନାହିଁ। ପୁଣି ସେଭ୍ ଚେଷ୍ଟା କରିବାକୁ ଏଠାରେ ରୁହନ୍ତୁ, କିମ୍ବା ଛାଡି ଯାଇ ସେହି ପରିବର୍ତ୍ତନ ହରାନ୍ତୁ।',
  'confirm.signOut':
    'ଏହି ଡିଭାଇସରେ ଆପଣଙ୍କର ଅଫଲାଇନ୍ ଡ୍ରାଫ୍ଟ କାମ ସେଭ୍ ହୋଇଛି ଯାହା ଏଯାଏଁ ପଠାଯାଇନାହିଁ। ସାଇନ୍ ଆଉଟ୍ କଲେ ସେହି ସ୍ଥାନୀୟ ଡ୍ରାଫ୍ଟ ଏବଂ ଫଟୋ ହଟିଯିବ। ତଥାପି ସାଇନ୍ ଆଉଟ୍ କରିବେ?',
  'shell.skip': 'ମୁଖ୍ୟ ବିଷୟବସ୍ତୁକୁ ଯାଆନ୍ତୁ',
  'shell.demo': 'କୃତ୍ରିମ ପ୍ରଦର୍ଶନ · କୌଣସି ପ୍ରାୟୋଜକଙ୍କ ପ୍ରକୃତ ପ୍ରତିକ୍ରିୟା ନାହିଁ · ଫଟୋ AQI ମାପ ନୁହେଁ',
  'shell.tagline': 'କ୍ଷେତ୍ର ପ୍ରମାଣ। ଉତ୍ତରଦାୟୀ ପ୍ରତିକ୍ରିୟା।',
  'shell.accountSecurity': 'ଆକାଉଣ୍ଟ ସୁରକ୍ଷା',
  'shell.connected': 'ସଂଯୁକ୍ତ',
  'shell.offline': 'ଅଫଲାଇନ୍',
  'shell.pending': '{n}ଟି ବାକି',
  'shell.signOut': 'ସାଇନ୍ ଆଉଟ୍',
  'shell.openConsole': 'କନସୋଲ୍ କାର୍ଯ୍ୟକ୍ଷେତ୍ର ଖୋଲନ୍ତୁ',
  'shell.noMembership': 'କୌଣସି କାର୍ଯ୍ୟକାରୀ ସଦସ୍ୟତା ନାହିଁ',
  'shell.reauth': 'ଆବଶ୍ୟକ ହେଲେ ପୁଣି ସାଇନ୍ ଇନ୍ କରନ୍ତୁ',
  'shell.signInAuthor': 'ମୂଳ ଲେଖକ ଭାବେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ',
  'shell.offlineNotice':
    'ପ୍ରସ୍ତୁତି ପରେ ଏହି ଡିଭାଇସରେ କ୍ଷେତ୍ର ରେକର୍ଡ କରିବା ଉପଲବ୍ଧ ରହେ। ସର୍ଭର ରସିଦ ଏବଂ ସମୀକ୍ଷକଙ୍କ ଅନ୍ତିମ ନିଷ୍ପତ୍ତି ପାଇଁ ସଂଯୋଗ ଆବଶ୍ୟକ।',
  'shell.prepareFailed': 'ସାଇନ୍ ଇନ୍ ହୋଇଛି। କ୍ଷେତ୍ର ପ୍ରସ୍ତୁତି ସମ୍ପୂର୍ଣ୍ଣ ହୋଇପାରିଲା ନାହିଁ; ସଂଯୁକ୍ତ ଥିବାବେଳେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
  'shell.pendingSignOut':
    'ଏହି ଡିଭାଇସରେ ବାକି ପ୍ରମାଣ ଅଛି। ସାଇନ୍ ଆଉଟ୍ ପୂର୍ବରୁ ଏହାକୁ ସିଙ୍କ୍ କରନ୍ତୁ; ଏହା ଅନ୍ୟ କାହାକୁ ହସ୍ତାନ୍ତର ହେବ ନାହିଁ।',
  'shell.prepared':
    'ଅଫଲାଇନ୍ ଶେଲ୍, କନଫିଗରେସନ୍ ଏବଂ ଅନୁମତିପ୍ରାପ୍ତ କାର୍ଯ୍ୟ ପ୍ରସ୍ତୁତ ହୋଇଛି। ବ୍ରାଉଜର୍ ଡାଟା ସଫା କଲେ ଏବେ ବି ପଠାଯାଇନଥିବା କାମ ହଟିଯାଇପାରେ।',
  'nav.field': 'କ୍ଷେତ୍ର କାର୍ଯ୍ୟକ୍ଷେତ୍ର',
  'nav.report': 'ରିପୋର୍ଟ',
  'nav.reports': 'ମୋର ରିପୋର୍ଟ',
  'nav.sync': 'ସିଙ୍କ୍',
  'nav.help': 'ସହାୟତା',
  'footer.privacy': 'ଗୋପନୀୟତା',
  'footer.help': 'ସହାୟତା ଏବଂ ସୁରକ୍ଷିତ ଫଟୋ',
  'language.label': 'ଭାଷା',
  'language.draftTitle': 'ଡ୍ରାଫ୍ଟ – ସମୀକ୍ଷା ବାକି',
  'language.draftNotice':
    'ଓଡ଼ିଆ ଲେଖା ଏକ ଡ୍ରାଫ୍ଟ ଏବଂ ଜଣେ ଦକ୍ଷ ଓଡ଼ିଆ ଭାଷୀ ଏହାକୁ ଏଯାଏଁ ସମୀକ୍ଷା କରିନାହାଁନ୍ତି। କିଛି ସ୍ପଷ୍ଟ ନହେଲେ ଇଂରାଜୀ ବ୍ୟବହାର କରନ୍ତୁ।',
  'language.useEnglish': 'ଇଂରାଜୀକୁ ବଦଳାନ୍ତୁ',
  'page.back': 'ମୋର କାର୍ଯ୍ୟକ୍ଷେତ୍ର',
  'help.title': 'ସୁରକ୍ଷିତ କ୍ଷେତ୍ର କାମ ପାଇଁ ସହାୟତା',
  'privacy.title': 'ଗୋପନୀୟତା ଏବଂ ପ୍ରମାଣର ସୀମା',
  'page.sub': 'ସଂରକ୍ଷିତ ନିର୍ଦ୍ଦେଶିକା · ଇଂରାଜୀ ମୂଳ ପାଠ · କୃତ୍ରିମ ପ୍ରଦର୍ଶନ',
  'help.safeTitle': 'କେବଳ ସୁରକ୍ଷିତ ଥିଲେ ହିଁ ଫଟୋ ନିଅନ୍ତୁ',
  'help.safeText':
    'ଚାଲୁଥିବା ମାଲ ପରିବହନ ରାସ୍ତା ଏବଂ ପ୍ରତିବନ୍ଧିତ ସମ୍ପତ୍ତିଠାରୁ ଦୂରରେ ରୁହନ୍ତୁ। ଗାଡି ଚଳାଇବା ସମୟରେ SHIELD ବ୍ୟବହାର କରନ୍ତୁ ନାହିଁ କିମ୍ବା ଡ୍ରାଇଭରଙ୍କ ପାଖରୁ ଫଟୋ ଉଠାନ୍ତୁ ନାହିଁ। ଫଟୋ ଇଚ୍ଛାଧୀନ; ଫଟୋ ନେବା ସୁରକ୍ଷିତ ନହେଲେ ସର୍ବଦା "ଫଟୋ ନାହିଁ" ବାଛନ୍ତୁ।',
  'help.permissionTitle': 'ସ୍ଥାନ କିମ୍ବା କ୍ୟାମେରା ଅନୁମତି ମିଳିଲା ନାହିଁ?',
  'help.permissionText':
    'ଗ୍ୟାଲେରି କିମ୍ବା "ଫଟୋ ନାହିଁ" ବାଛନ୍ତୁ। GPS ଉପଲବ୍ଧ ନ ଥିଲେ କିମ୍ବା ଠିକ୍ ନ ଥିଲେ ଏକ ପରିଚିତ ସ୍ଥାନ ଲେଖନ୍ତୁ। ଅନିଶ୍ଚିତତା ସ୍ପଷ୍ଟ ରଖନ୍ତୁ; ସ୍ଥାନାଙ୍କ ନିଜେ ତିଆରି କରନ୍ତୁ ନାହିଁ।',
  'help.prepareTitle': 'ସଂଯୋଗ ଛାଡିବା ପୂର୍ବରୁ ପ୍ରସ୍ତୁତ ହୁଅନ୍ତୁ',
  'help.prepareText':
    'ଅନଲାଇନରେ ସାଇନ୍ ଇନ୍ କରି "କ୍ଷେତ୍ର ପାଇଁ ପ୍ରସ୍ତୁତ କରନ୍ତୁ" ବାଛନ୍ତୁ। ଅଫଲାଇନ୍ ପ୍ରସ୍ତୁତି ପର୍ଯ୍ୟନ୍ତ ଅପେକ୍ଷା କରନ୍ତୁ। ଦିଆଯାଇଥିବା କାର୍ଯ୍ୟ ଏକ ସତେଜତା ସମୟ ସହ ସଂରକ୍ଷିତ ହୁଏ। ସେଭ୍ ହୋଇଥିବା କାମ ପଠାଇବାକୁ ପୁଣି ସଂଯୋଗ କରି "ବର୍ତ୍ତମାନ ସିଙ୍କ୍ କରନ୍ତୁ" ବ୍ୟବହାର କରନ୍ତୁ।',
  'help.pendingTitle': 'ବାକି, ପ୍ରତ୍ୟାଖ୍ୟାତ କିମ୍ବା ସମୟ ସମାପ୍ତ ସାଇନ୍ ଇନ୍',
  'help.pendingText':
    'ସିଙ୍କରେ ପ୍ରତ୍ୟେକ ଜିନିଷ ଯାଞ୍ଚ କରନ୍ତୁ। ମିଳିଥିବା ରିପୋର୍ଟର ଫଟୋ ଏବେ ବି ଅପେକ୍ଷାରେ ଥାଇପାରେ। ପ୍ରତ୍ୟାଖ୍ୟାତ ଛବି ରସିଦରେ ବଦଳାନ୍ତୁ। ସାଇନ୍ ଇନ୍ ସମୟ ସମାପ୍ତ ହେଲେ ମୂଳ ଲେଖକ ଭାବେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ; ଡ୍ରାଫ୍ଟ ଡିଭାଇସରେ ରହେ। ପୁରୁଣା କାର୍ଯ୍ୟ ନିଷ୍ପତ୍ତି ପାଇଁ ରିଫ୍ରେଶ୍ ଏବଂ ଜାଣିଶୁଣି ମେଳ କରିବା ଆବଶ୍ୟକ।',
  'help.storageTitle': 'ଷ୍ଟୋରେଜ୍ ପୂର୍ଣ୍ଣ କିମ୍ବା ବାଧାପ୍ରାପ୍ତ କାମ',
  'help.storageText':
    'କାମ ପଠାଯାଇନଥିବା ବେଳେ ବ୍ରାଉଜର୍ ଡାଟା ସଫା କରନ୍ତୁ ନାହିଁ। ଏକ ଇଚ୍ଛାଧୀନ ଫଟୋ ହଟାନ୍ତୁ କିମ୍ବା ଅନ୍ୟ ଅଦରକାରୀ ସ୍ଥାନ ଖାଲି କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ। "ସେଭ୍ ହୋଇପାରିଲା ନାହିଁ" ଚେତାବନୀର ଅର୍ଥ କୌଣସି ସ୍ଥାନୀୟ ରସିଦ ତିଆରି ହୋଇନାହିଁ। ଭୁଲରେ ଅନ୍ୟ ବ୍ୟକ୍ତିଙ୍କୁ ହସ୍ତାନ୍ତର ରୋକିବାକୁ ଅପେକ୍ଷାରତ କାମ ଥିବାବେଳେ ସାଇନ୍ ଆଉଟ୍ ବନ୍ଦ ରହେ।',
  'help.assistTitle': 'ସହାୟତା ଦରକାର?',
  'help.assistText':
    'ଯିଏ ଆପଣଙ୍କୁ ଆମନ୍ତ୍ରିତ ଡେମୋ ଆକାଉଣ୍ଟ ଦେଇଛନ୍ତି ତାଙ୍କୁ ପଚାରନ୍ତୁ। ଏହି ପ୍ରଦର୍ଶନରେ କୌଣସି ସାର୍ବଜନୀନ ହେଲ୍ପଡେସ୍କ କିମ୍ବା ସ୍ୱୟଂଚାଳିତ ଜରୁରୀକାଳୀନ ପ୍ରତିକ୍ରିୟା ନାହିଁ। ଇଂରାଜୀ ଲେବଲ୍ ପରୀକ୍ଷିତ; ଏହି ଓଡ଼ିଆ ଏକ ଡ୍ରାଫ୍ଟ, ଏବଂ ସମୀକ୍ଷିତ ଓଡ଼ିଆ ପାଇଲଟ୍ ପାଇଁ ଆବଶ୍ୟକ।',
  'help.privacyLink': 'ଗୋପନୀୟତା ସୂଚନା ପଢନ୍ତୁ',
  'privacy.factsTitle': 'କେବଳ ପ୍ରତିକ୍ରିୟା ପାଇଁ ଆବଶ୍ୟକ ତଥ୍ୟ',
  'privacy.factsText':
    'SHIELD ଏକ ଘଟଣାର ବର୍ଗ, ଦେଖିବା ସମୟ, ଏକ ସ୍ଥାନ କିମ୍ବା ପରିଚିତ ସ୍ଥାନ, ଇଚ୍ଛାଧୀନ ଟିପ୍ପଣୀ ଏବଂ ଇଚ୍ଛାଧୀନ ଫଟୋ ସଂରକ୍ଷଣ କରେ। ନାମ, ଫୋନ୍, ସ୍ୱାସ୍ଥ୍ୟ ଇତିହାସ ଏବଂ ଆଧାର ରିପୋର୍ଟ ଫର୍ମର ଅଂଶ ନୁହେଁ।',
  'privacy.whoTitle': 'କିଏ କ’ଣ ଦେଖିପାରନ୍ତି',
  'privacy.whoText':
    'ରିପୋର୍ଟକର୍ତ୍ତା ନିଜ ରସିଦ ଦେଖନ୍ତି। ଦାୟିତ୍ୱପ୍ରାପ୍ତ କର୍ମଚାରୀ ଅନୁମତିପ୍ରାପ୍ତ କାର୍ଯ୍ୟ ତଥ୍ୟ ପାଆନ୍ତି। ସମୀକ୍ଷକ ନିଜ ଅନୁମତିପ୍ରାପ୍ତ ସାଇଟ୍ ଦେଖନ୍ତି। ବ୍ୟକ୍ତିଗତ ଫଟୋ ସ୍ୱଳ୍ପ ସମୟର, ସେସନ୍-ଅନୁମୋଦିତ ଲିଙ୍କ ମାଧ୍ୟମରେ ଦିଆଯାଏ। ଆଡମିନ୍ ସ୍ଥିତି କେସ୍ ବନ୍ଦ କରିବାର ଅଧିକାର ଦିଏ ନାହିଁ।',
  'privacy.savedTitle': 'ଏଠାରେ ସେଭ୍ ହେବା ଏବଂ ପହଞ୍ଚିବା ଅଲଗା',
  'privacy.savedText':
    'ସ୍ଥାନୀୟ ସେଭ୍ ଏହି ଡିଭାଇସରେ ରହେ; ଏହା କୌଣସି କର୍ତ୍ତୃପକ୍ଷଙ୍କୁ ସୂଚନା ନୁହେଁ। ବ୍ରାଉଜର୍ ଡାଟା ସଫା, ବ୍ରାଉଜର୍ ଦ୍ୱାରା ହଟାଇବା କିମ୍ବା ଡିଭାଇସ୍ ହଜିଗଲେ ପଠାଯାଇନଥିବା ରେକର୍ଡ ହଟିଯାଇପାରେ। ଏହି ଡେମୋ ଏକ ଡିଭାଇସରେ ଜଣେ ବ୍ୟକ୍ତିଙ୍କ ବ୍ୟବହାର ପାଇଁ; ସ୍ଥାନୀୟ ଷ୍ଟୋରେଜ୍ ଏକ ଆପୋସ ହୋଇଥିବା ଡିଭାଇସରୁ ସୁରକ୍ଷା ଦିଏ ନାହିଁ।',
  'privacy.demoTitle': 'ପ୍ରଦର୍ଶନ ତଥ୍ୟ ଏବଂ ଦାବି',
  'privacy.demoText':
    'ସମସ୍ତ ଡେମୋ ସାଇଟ୍ ଏବଂ ଆକାଉଣ୍ଟ କାଳ୍ପନିକ। କୌଣସି ପ୍ରାୟୋଜକ ପ୍ରକୃତ ପ୍ରତିକ୍ରିୟା ଚଳାଉଛନ୍ତି ବୋଲି ଦାବି କରାଯାଉନାହିଁ। ଫଟୋ ଯାଞ୍ଚରେ ମାର୍ଗଦର୍ଶନ କରେ; ଏହା AQI, ଆଇନଗତ ଉଲ୍ଲଂଘନ କିମ୍ବା ସ୍ୱାସ୍ଥ୍ୟ ପରିଣାମ ପ୍ରମାଣ କରେ ନାହିଁ। ସମୀକ୍ଷିତ ଓଡ଼ିଆ ଏବଂ ଏକ ପ୍ରକୃତ ଗୋପନୀୟତା/ସଂରକ୍ଷଣ/ଅଭିଯୋଗ ପ୍ରକ୍ରିୟା ପାଇଲଟ୍ ପାଇଁ ପୂର୍ବସର୍ତ୍ତ।',
  'privacy.helpLink': 'ସୁରକ୍ଷିତ ଫଟୋ ସହାୟତା ଖୋଲନ୍ତୁ',
};

export const odiaStatus: Partial<Record<StatusKey | 'local', string>> = {
  report_received: 'ରିପୋର୍ଟ ମିଳିଛି',
  review_recorded: 'ମାନବ ସମୀକ୍ଷା ରେକର୍ଡ ହୋଇଛି',
  inspection_assigned: 'ଯାଞ୍ଚ ଦାୟିତ୍ୱ ଦିଆଯାଇଛି',
  inspection_recorded: 'ପରିଦର୍ଶନ ରେକର୍ଡ ହୋଇଛି',
  mitigation_assigned: 'ପଦକ୍ଷେପ ଦାୟିତ୍ୱ ଦିଆଯାଇଛି',
  mitigation_recorded: 'ପଦକ୍ଷେପ ରେକର୍ଡ ହୋଇଛି',
  closure_requested: 'ସ୍ୱାଧୀନ ସମୀକ୍ଷା ଅନୁରୋଧ କରାଯାଇଛି',
  closure_approve: 'ସମୀକ୍ଷା ପରେ ବନ୍ଦ ରେକର୍ଡ ହୋଇଛି',
  closure_request_rework: 'ଅଧିକ କାମ ଅନୁରୋଧ କରାଯାଇଛି',
  case_reopened: 'ସମୀକ୍ଷା ପାଇଁ ପୁଣି ଖୋଲାଯାଇଛି',
  information_open: 'ରିପୋର୍ଟକର୍ତ୍ତାଙ୍କ ଉତ୍ତର ଅପେକ୍ଷାରେ',
  information_answered: 'ଉତ୍ତର ଦିଆଯାଇଛି',
  information_withdrawn: 'ଉତ୍ତର ବିନା ବନ୍ଦ ହୋଇଛି',
  information_reply_received: 'ରିପୋର୍ଟକର୍ତ୍ତାଙ୍କ ଉତ୍ତର ମିଳିଛି',
  received: 'ମିଳିଛି',
  under_review: 'ସମୀକ୍ଷାଧୀନ',
  needs_information: 'ଅଧିକ ସୂଚନା ମଗାଯାଇଛି',
  assigned: 'ଯାଞ୍ଚ ଦାୟିତ୍ୱ ଦିଆଯାଇଛି',
  inspected: 'ପରିଦର୍ଶନ ରେକର୍ଡ ହୋଇଛି',
  mitigation_pending: 'ପଦକ୍ଷେପ ବାକି ଅଛି',
  closure_review: 'ସ୍ୱାଧୀନ ସମୀକ୍ଷା ଅପେକ୍ଷାରେ',
  closed: 'ବନ୍ଦ',
  unsupported: 'ସମର୍ଥିତ ନୁହେଁ',
  draft: 'ଏହି ଡିଭାଇସରେ ଡ୍ରାଫ୍ଟ',
  queued: 'ଏହି ଡିଭାଇସରେ ସେଭ୍ ହୋଇଛି। ଏଯାଏଁ ପହଞ୍ଚିନାହିଁ।',
  sending: 'ପଠାଯାଉଛି',
  blocked: 'ଧ୍ୟାନ ଆବଶ୍ୟକ',
  auth_required: 'ସାଇନ୍ ଇନ୍ ଆବଶ୍ୟକ',
  quarantined: 'ଫଟୋ ଯାଞ୍ଚ ବାକି',
  ready: 'ଫଟୋ ମିଳିଛି',
  rejected: 'ଫଟୋ ପ୍ରତ୍ୟାଖ୍ୟାତ',
  uploading: 'ଫଟୋ ଅପେକ୍ଷାରେ',
  reserved: 'ଫଟୋ ଅପେକ୍ଷାରେ',
  expired: 'ଫଟୋ ଅପଲୋଡ୍ ସମୟ ସମାପ୍ତ',
  submitted: 'ଦାଖଲ ହୋଇଛି',
  accepted: 'ଗ୍ରହଣ ହୋଇଛି',
  rework: 'ପୁଣି କାମ ଅନୁରୋଧ',
  inspection: 'ଯାଞ୍ଚ',
  mitigation: 'ପ୍ରତିକାର',
  dust_event: 'ସନ୍ଦିଗ୍ଧ ଧୂଳି ଘଟଣା',
  road_condition: 'ରାସ୍ତାର ଅବସ୍ଥା',
  other: 'ଅନ୍ୟ ପର୍ଯ୍ୟବେକ୍ଷଣ',
  landmark: 'ପରିଚିତ ସ୍ଥାନ',
  device_gps: 'ଡିଭାଇସ୍ GPS',
  visible_dust_observed: 'ଦୃଶ୍ୟମାନ ଧୂଳି ଦେଖାଗଲା',
  not_observed_during_visit: 'ପରିଦର୍ଶନ ସମୟରେ ଦେଖାଗଲା ନାହିଁ',
  unable_to_access: 'ପହଞ୍ଚିବା ସମ୍ଭବ ହେଲା ନାହିଁ',
  wrong_location: 'ଭୁଲ ସ୍ଥାନ',
  referred: 'ଅନ୍ୟତ୍ର ପଠାଯାଇଛି',
  source: 'ମୂଳ ଫଟୋ',
  inspection_evidence: 'ଯାଞ୍ଚ ପ୍ରମାଣ',
  action_evidence: 'ପଦକ୍ଷେପ ପ୍ରମାଣ',
  road_cleaning_recorded: 'ରାସ୍ତା ସଫା ରେକର୍ଡ ହୋଇଛି',
  suppression_activity_recorded: 'ଧୂଳି ଦମନ କାର୍ଯ୍ୟ ରେକର୍ଡ ହୋଇଛି',
  monitoring_requested: 'ମନିଟରିଂ ଅନୁରୋଧ କରାଯାଇଛି',
  referral_recorded: 'ଅନ୍ୟତ୍ର ପଠାଇବା ରେକର୍ଡ ହୋଇଛି',
  inside_site: 'ସାଇଟ୍ କରିଡର ଭିତରେ',
  buffer_zone: 'ବଫର୍ ଅଞ୍ଚଳ',
  outside_site: 'ସାଇଟ୍ ସୀମା ବାହାରେ',
  landmark_only: 'କେବଳ ପରିଚିତ ସ୍ଥାନ',
  unconfigured: 'କୌଣସି ସୀମା ନିର୍ଦ୍ଧାରିତ ନାହିଁ',
  local: 'ସ୍ଥାନୀୟ',
};

export type Language = 'en' | 'or';
const STORAGE_KEY = 'shield-language';
const listeners = new Set<() => void>();
const hasWindow = typeof window !== 'undefined';

function stored(): Language {
  try {
    return hasWindow && localStorage.getItem(STORAGE_KEY) === 'or' ? 'or' : 'en';
  } catch {
    return 'en'; // English remains available when preference storage is unavailable.
  }
}

let language: Language = stored();

export function getLanguage(): Language {
  return language;
}

export function setLanguage(next: Language) {
  if (next === language) return;
  language = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* The choice still applies to this page when preference storage is unavailable. */
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (hasWindow) {
  // Keep open tabs consistent; a change never reloads or remounts forms.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    const next = stored();
    if (next === language) return;
    language = next;
    listeners.forEach((listener) => listener());
  });
}

/** Re-renders the caller (and its subtree) when the language changes. State is preserved. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, () => 'en');
}

type Vars = Record<string, string | number>;
const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)) : text;

/** English unless Odia is selected and has this key; a missing Odia string shows tested English. */
export function t(key: MessageKey, vars?: Vars): string {
  const value = (language === 'or' && odia[key]) || english[key];
  return value ? fill(value, vars) : 'Text unavailable. Use the tested English interface.';
}

/** Tested English regardless of the chosen language (desktop console, non-field pages). */
export function en(key: MessageKey, vars?: Vars): string {
  return fill(english[key], vars);
}

/** Whether `t(key)` currently renders Odia (false means the English fallback is shown). */
export function isOdia(key: MessageKey): boolean {
  return language === 'or' && Boolean(odia[key]);
}

/** Localized status vocabulary; unknown codes fall back to English formatting. */
export function statusText(value: string): string {
  if (language === 'or' && odiaStatus[value as StatusKey]) return odiaStatus[value as StatusKey]!;
  return englishStatus(value);
}

export function englishStatus(value: string): string {
  if (!value) return english['common.unknown'];
  const known = (statusLabels as Record<string, string>)[value];
  if (known) return known;
  const spaced = value.replaceAll('_', ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

let reverse: Map<string, MessageKey> | null = null;
/** Re-renders a stored interface message in the current language. Other text is returned unchanged. */
export function localize(message: string): string {
  if (!message) return message;
  if (!reverse) {
    reverse = new Map();
    for (const key of Object.keys(english) as MessageKey[]) {
      reverse.set(english[key], key);
      const translated = odia[key];
      if (translated) reverse.set(translated, key);
    }
  }
  const key = reverse.get(message);
  return key ? t(key) : message;
}
