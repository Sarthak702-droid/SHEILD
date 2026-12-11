# Prepared Android acceptance environment — 11 December 2026

Status: **ready for physical testing; physical Android acceptance NOT RUN**.

Live application: https://shield-field-evidence.vercel.app  
Isolated site: **SYNTHETIC Android acceptance 8ac09c**  
Site ID: `b55cd354-a348-4471-a251-08bff98f8826`  
Tenant ID: `409a0a36-7b7f-4e2c-92ff-3fa40cd31408`

Four new managed identities are active, each with exactly one site role: Reporter, Inspector, Contractor and Reviewer. They are distinct accounts using owner-controlled email aliases delivered to one verified mailbox. No additional administration, configuration-owner or export access was granted. Exact aliases and login steps are in the owner-only handoff pack, outside the repository's public documents.

## Private handoff files

- `.runtime/android-manual-acceptance/LOGIN_INSTRUCTIONS.md`: exact role emails, OTP procedure, direct fixture links, handoffs and cleanup instructions.
- `.runtime/android-manual-acceptance/android-test-pack.zip`: eight handoff files only—login guide, fixture IDs, runbook, checklist, blank test record and three labelled PNGs.
- `.runtime/android-manual-acceptance/PRACTICE_DATA.json`: canonical case/report/task IDs.
- `.runtime/android-manual-acceptance/verification.json`: setup verification evidence.

The pack contains no server credentials, passwords, bearer sessions, one-time login links, OTPs, MFA secrets or provisioning scripts. Transfer the handoff files to the phone through your approved private method; they are not a public signup or downloadable public credential bundle.

## Ready practice fixtures

| Fixture | Case ID | Ready actor/action | State |
| --- | --- | --- | --- |
| Inspection practice | `7c5831ee-a740-447d-9f0c-80f7b9ddb202` | Inspector task `99fada08-d17e-45f1-b3c9-c00de08d4524` | Assigned |
| Mitigation practice | `ee66632c-7ee0-4fa6-b8bf-685402986523` | Contractor task `17f507f6-3087-41a5-8a72-b2d82452fc30` | Mitigation pending |

Reporter owns both practice receipts and Reviewer can see both open cases. The second fixture includes a clearly labelled API-seeded synthetic inspection solely to reach the action branch. Neither fixture is a real field report or a completed physical test. For actual Run A/B, create two fresh reports on the phone using [the runbook](ANDROID_OFFLINE_TEST_RUNBOOK.md) and [blank record](ANDROID_TEST_RECORD_TEMPLATE.md).

Configuration remains revision 1 with canonical choices, default-off optional review tools, no site boundary and no sensitive-place reference dataset. Task deadlines follow the existing site assignment limits. No genuine site settings, roles or source records were changed.

## Verified behavior

**14 setup checks passed** using genuine managed sessions and actual live responses: exact identities/site roles/default destinations, default-off tools, review/admin boundaries, assigned task-kind isolation, rejection of another tenant's case, expected practice records, and all four role workspaces. Verification browser sessions were signed out afterward; accounts remain enabled for the phone operator.

No invitation or sign-in emails were dispatched during setup. The operator requests a fresh email code at sign-in; record that actual delivery as part of physical preparation. These administratively provisioned accounts need no invitation acceptance or password. Use the exact alias with email-code login; Google sign-in with the owner's base mailbox opens that mailbox's existing identity.

Original non-synthetic dataset remains **2,224 reports and 3,511 case events**. The new tenant contains four role memberships and two explicitly synthetic practice reports. No physical gate is marked complete by this preparation.

## Retirement

No automatic deletion or reminder was scheduled. Keep the setup active until the owner finishes testing. After all pending work is acknowledged and private evidence retained, the authorized maintainer can retire only this exact tenant/site/four identities. Preserve source and audit history. Exact bindings and run metadata are in the private manifest; do not disable original accounts or erase a phone holding unsent work.
