# Physical Android: offline report-to-closure acceptance

Prepared: 11 December 2026. This is a procedure, **not a claim that a physical Android test has passed**.

Application: https://shield-field-evidence.vercel.app  
Record the deployment being tested; the latest recorded baseline is `dpl_CJXNmarv77ihTXZe1JcBhmzwr3KZ`. Confirm the current release with the maintainer before running. Save results in a copy of the [result template](ANDROID_TEST_RECORD_TEMPLATE.md).

**What “offline end to end” means:** reporter capture, inspector result and contractor result survive offline saving/reopening, then sync once connectivity returns. Reviewer review, assignment and final independent closure require connectivity. This procedure does not expect offline server decisions or background upload while the phone is closed.

## 1. People, accounts and devices

Ask the authorized coordinator to prepare an isolated **SYNTHETIC Android acceptance** site and invited test identities. Previous automated/live test identities have been removed; local `@shield.demo` credentials are not hosted logins.

| Actor | Required scope | Device/session |
| --- | --- | --- |
| Reporter R | Reporter at the test site | Actual Android phone |
| Inspector I | Inspector at the same site; assigned inspection | Actual Android phone for the offline inspection phase |
| Contractor C | Contractor at the same site; assigned mitigation | Actual Android phone for the offline action phase |
| Reviewer V | Reviewer at the same site, distinct identity from proof author | Separate online desktop/browser session |
| Coordinator A | Authorized tenant admin; designated owner only if configuration needs publication | Separate online session; admin alone cannot review/approve proof |

Existing available Android phones can be used for separate actors. With **one phone**, run R, I and C sequentially. Before each switch, finish the previous actor's sync, confirm its pending count is zero, verify server acknowledgment/media state and preserve its receipt IDs. Do not sign out with unsent work or accept a prompt to discard drafts. Each new actor must sign in and prepare online before going offline. Do not bypass an original-author/account-switch warning.

Prerequisites:

- [ ] Agree tester names, test-site/role mapping, private recording location and evidence access/retention.
- [ ] Use ordinary Chrome browsing or an installed SHIELD PWA, not Incognito. Record the chosen mode and keep it consistent through each run.
- [ ] Record phone manufacturer/model, Android/Chrome versions, test date/time zone, battery/storage and network used. Use the actual physical phone; desktop emulation does not qualify.
- [ ] Use synthetic notes and harmless test photos with no bystanders, private documents or unsafe activity. Do not simulate a real government response, dust exposure or physical mitigation operation.
- [ ] Keep optional priority, related observations, map and visual-cue flags off for the core acceptance run. Keep AI operation disabled.
- [ ] Use at most three JPEG/PNG photos, each at most 5 MB. Use a genuine supported test file; do not rename another format to `.jpg`.
- [ ] Finish first-time sign-in/OTP/Google/MFA while online. Do not record credentials, OTPs or authenticator setup keys.
- [ ] Keep device time automatic. Do not alter the phone clock to manufacture an expired session.

Optional installation: in current Android Chrome, use **More → Install and create shortcut → Install**, then follow the prompts. Labels can vary by browser/device; record whether you installed an app or only a shortcut. Installation is not proof that offline preparation succeeded. [Google's Android web-app instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en).

## 2. Run IDs and evidence

Complete **Run A and Run B**, with a new source report and different client/report/case IDs for each. Suggested identifiers: `ANDROID-YYYYMMDD-A` and `ANDROID-YYYYMMDD-B`. Prefix all source/task/review notes with the run ID and `SYNTHETIC`.

Keep a screen recording or witness record spanning offline save → process stop → offline reopening. Save these checkpoints privately:

| Evidence | Capture |
| --- | --- |
| E01 | Phone/version/build/mode, actor/site and successful field preparation |
| E02 | Airplane mode, Wi-Fi and mobile data off; app offline indicator |
| E03 | Completed source fields and local receipt before restart |
| E04 | Same receipt/photo/location-or-landmark/note after offline process restart |
| E05 | Received server receipt, source media state and one matching reviewer case |
| E06 | Inspection task ID, offline saved intent/reopening and acknowledged result |
| E07 | Mitigation task ID, offline saved proof/intent/reopening and acknowledged result |
| E08 | Closure review, distinct reviewer decision and final reporter outcome |
| E09 | Final pending counts, defect references and tester/witness sign-off |

Record source client ID/receipt URL **before sync**, then canonical report ID, case ID, task IDs and timestamps once available. A screenshot of a success notice alone is insufficient.

## 3. Run A — photo path

### A1. Prepare the reporter online

1. Sign in as **R** at `/login`; confirm the displayed actor and test site.
2. Open **Report** and tap **Prepare for field**. Wait until field readiness says **Prepared**, without a preparation error. Open Help/Privacy once while connected.
3. Confirm there is no unrelated pending work. Save E01. Do not clear storage, reinstall or update the app during the run.

**Pass:** this actor/site has a prepared offline shell/configuration and the correct reporting role.

### A2. Disconnect and save the source

4. Turn on airplane mode, explicitly turn **Wi-Fi and mobile data off**, and return to SHIELD. Confirm the app indicates **Offline**. A remembered Wi-Fi connection must not leave the phone online. Save E02.
5. Select a harmless test JPEG/PNG using **Camera or gallery**, then **Continue**. Enter category, observation time, a unique run-ID landmark and a meaningful synthetic note.
6. Use **Use GPS** if permitted and available. Record actual coordinates/accuracy if acquired. If GPS is unavailable offline, retain the error evidence and use the landmark fallback; do not invent coordinates. To claim GPS retention separately, obtain a real fix while connected, disconnect again, then repeat the saved/reopened GPS variant.
7. Tap **Save report on this device**. Record the local receipt URL/client ID and E03.

**Pass:** photo plus location-or-landmark and note are retained; the receipt says **Saved on this device / Not received yet**. No server receipt, reviewer delivery or closure is claimed while offline.

### A3. Stop the process and reopen while still offline

8. Preserve the recording/receipt reference. In Android app settings, use **Force stop** for the browser/app process used in the run. For an installed PWA, record which installed-app/backing-Chrome processes were stopped. Manufacturer menus differ. Removing a card from Recents alone does not prove the browser process was terminated.
9. Keep airplane mode on and both radios off. Reopen through the same Chrome profile or installed-app entry. Open **My reports** and the same receipt, or reopen its saved local URL.
10. Verify the same client ID, photo, category, time, GPS/accuracy when present, landmark and note. Save E04. Optionally reboot the phone and repeat as an additional labelled check; it does not replace the required recorded restart.

**Pass:** the same saved record opens with intact evidence and still says not received. If the shell does not open or fields/photos disappear, mark **FAIL/BLOCKED**, preserve the device and investigate. **Never use Clear storage, Clear site data, uninstall, or a different profile as a recovery step.**

### A4. Reconnect without creating another source

11. Turn airplane mode off and restore the declared network. Open the existing receipt or **Sync**. Automatic sync may begin; use **Sync now** if needed. Do not create a replacement report for the same test observation.
12. Wait for **Report received** and record canonical report/case IDs, server receipt time and photo state. Metadata may be acknowledged before media validation; record that distinction. Wait for **Photo received/Ready** before treating a photo as usable proof. Record actual elapsed time, not an assumed service guarantee.
13. Tap **Sync now** again and refresh/reopen the receipt. In V's reviewer queue, find the exact run-ID case. Confirm one logical source/case and the same IDs, not merely one row in a default filtered page. If duplicates are suspected, ask the maintainer for a scoped read-only lookup by the recorded client ID.

**Pass:** no pending source operation remains; one logical source/case exists, receipt IDs stay stable, media state is truthful and V can read the authorized source. Save E05.

### A5. Review and assign inspection online

14. On V's online session, open that case. Under **Review the observation**, choose **Accept for inspection**, record appropriate visual relevance and a nonblank synthetic **Review note / location clarification**, then **Save human review**.
15. Select I under **Named assignee**, enter a valid due time and safe synthetic **Instructions**, then **Assign inspector**. Record inspection task ID.

**Pass:** the case is assigned and the named inspector can find that task; another unassigned actor is not used as a substitute. Reviewer writes are performed online.

### A6. Inspector saves and recovers offline work

16. On Android, sign in as **I** online using the account-switch rules above. Open **My tasks**, refresh current facts, open the assigned inspection, and **Prepare for field** so the assignment/details are cached.
17. Disable connectivity again. Enter **Visit finding**, **Visit time**, and **Observation / action note** for the clearly synthetic scenario. For this full mitigation branch, use the fixture's “visible dust observed” finding; do not present a real unobserved event as field evidence. Optional **Capture visit GPS** is a reported location, not proof of presence.
18. Tap **Save result on this device**. Confirm the intent appears in Sync. Stop/reopen the process offline and verify that pending intent/fields/photos remain. Reconnect and **Sync now**.
19. On V's case, refresh and verify exactly one acknowledged inspection result linked to the recorded task; the case reaches **Inspected**, not Closed. Save E06.

**Pass:** the pending result survives restart and syncs once under I's own identity. Do not call a local result a completed server inspection.

### A7. Assign mitigation online; contractor saves proof offline

20. On V's case, use **Assign approved mitigation**. Choose C, a configured approved action (for example **Road cleaning recorded** when present), due time and synthetic instructions; tap **Create mitigation task**. No real road-cleaning operation is required by this test.
21. Sign in as **C** on Android online after the previous actor's work is acknowledged. Open the correct task under **My tasks**, refresh and **Prepare for field**.
22. Disconnect. Enter **Action time**, a clearly synthetic **Observation / action note**, and a valid test proof photo. Tap **Save result on this device**. Stop/reopen offline and verify pending intent/proof survives.
23. Reconnect and **Sync now**. Wait for proof validation and result acknowledgment. The UI also queues a **separate closure-review request** for a mitigation result; it must be acknowledged too. If “result received” remains with review request pending, retry the existing operation instead of creating a second action. Save E07.

**Pass:** one action result is acknowledged, proof is ready, both pending steps clear and V sees **Independent closure review / closure review**. Local saving, result submission, media readiness and case closure remain distinct.

### A8. Independent closure and reporter outcome

24. Confirm V's identity is different from C/proof author. C must not have a closure-approval action for their own proof. Do not grant extra reviewer privileges just to force this negative test; use the prepared scope tests below if a coordinator has arranged a dedicated dual-role fixture.
25. On V's online case, review source, inspection, action/proof or explicit exception, and timeline. Select the approving decision, enter a nonblank **Reason**, and **Record closure decision**. Record resulting status/version/time.
26. Return to **R**, open the same server receipt under **My reports**, and **Refresh disposition**. Capture E08/E09.

**Pass:** V sees **Closed**, R sees the same reviewed disposition, original history remains, internal staff/proof data is not exposed to R, and no copy claims “air is safe.” Reviewer closure cannot be completed offline.

## 4. Run B — permission denial and no-source-photo fallback

Repeat A1–A8 with a **new** run ID/source. Required changes:

- Deny the location request using the actual phone/site permission control; record the understandable error. Complete the required landmark. Do not reset all site data to reset a permission.
- Exercise camera denial if the OS/browser prompts, then use **No photo / unsafe to capture** for the source. Record the actual chooser/permission behavior; an absent OS prompt is not a passed camera-denial test. Never force a fake source photo.
- Save the source offline, force-stop/reopen offline and recover it. Confirm no-photo is shown honestly rather than pending/ready photo.
- Complete inspector and contractor offline phases and independent online closure again. A contractor may still attach an allowed test proof photo. If testing no proof photo too, supply a nonblank **Evidence exception reason** and have V explicitly review it; absence of evidence is not silently treated as ready proof.
- Record fresh source/case/task IDs. Neither reopening Run A nor replaying its old commands counts as a second complete run.

If Run A had no usable GPS fix, add the separate GPS-retention variant before claiming both GPS and fallback paths were covered.

## 5. Recovery and access matrix — separate synthetic cases/tasks

Run these without destroying the two successful runs. If a scenario needs a coordinator-controlled session or grant change, arrange it first and mark it blocked if that prerequisite is unavailable.

| ID | Physical action | Required result / recovery |
| --- | --- | --- |
| F01 — interrupted upload | Use a distinct source/proof photo; interrupt connectivity during sync, then reconnect and retry existing intent | Existing receipt remains; metadata and pending media stay separate; retry completes without a new logical report/result |
| F02 — repeated sync | Press Sync now again after acknowledgment; reopen and refresh | Same IDs and one logical result; no duplicate initial case or action |
| F03 — expired/revoked session | Preserve unsent work; coordinator revokes only the isolated test session, or let it genuinely expire; reconnect and sync | Sending pauses with sign-in recovery. Sign in online as the original actor, complete MFA if required, then retry. No false received state or loss of intent |
| F04 — wrong actor with queued work | With one test actor's unsent operation, attempt another test actor's sign-in | Original-author guard blocks transfer; return to the original actor and finish recovery. Do not clear storage to get past it |
| F05 — online role revocation | Coordinator revokes the test actor's relevant site role while its evidence is queued, then reconnect/sync | New unauthorized server writes fail; local intent remains. No claim of instant cache wipe. Coordinator deliberately restores the correct role/revision for recovery |
| F06 — stale task | After caching a test task, coordinator/reviewer changes it through an allowed workflow; reconnect and submit stale intent | Conflict/block preserves old intent. Refresh, inspect current facts and use **Review and revise saved task intent** only where offered. Do not silently overwrite or recreate an already acknowledged result |
| F07 — rejected/oversized photo | Try an unsupported/over-5-MB test file; separately exercise an actual rejected media record in an approved fixture | Clear error; report/other valid evidence retained. Use the explicit replacement path. Pending/rejected proof cannot pass as ready |
| F08 — scope and independence | Try a wrong-site case/task URL or a different actor's receipt. If a dual-role proof-author fixture exists, attempt own-proof approval | Denied/no approval action; no other actor's data leaks. Distinct authorized V can decide the case |
| F09 — optional tools off / tiles unavailable | Keep optional flags off for a core loop; separately use the available map's vector fallback if approved | Reporting, queue, task work and closure remain usable; no fabricated score/model/tile availability |
| F10 — device storage failure | Only on a dedicated empty test profile/device using a controlled non-destructive fixture, or record as NOT RUN | Cannot-save message preserves edits and does not create a false receipt. Never fill a personal phone or clear a profile holding unsent work |

A manually toggled network does **not** prove the exact “server committed but response was lost” condition. That boundary already has automated evidence; claiming a physical dropped-response reproduction requires a coordinated fault-injection run and server/client ID correlation. Label plain airplane-mode interruption accurately.

## 6. Pass/fail, cleanup and handoff

- M01 can be proposed for sign-off only when both complete physical runs pass on the recorded build/device and all required E01–E09 evidence is present. A fallback-only run does not prove photo recovery.
- Any lost evidence, false received state, duplicate logical command, scope leak or own-proof approval is a failed critical check. Preserve the device/IDs, record the defect and rerun affected/downstream checks after the fix.
- If a prerequisite/control is unavailable, mark that scenario **BLOCKED/NOT RUN**, state why and name the owner. Do not replace it with a desktop result and call it physical evidence.
- Before authorized test-account cleanup, confirm pending work is zero and server receipts/results/proof are acknowledged. Export the private test record; retain source/audit history in the isolated test site. Have the coordinator revoke/disable only the exact test accounts/sites and restore any altered test configuration.
- Do not delete original operational reports, wipe a phone with unsent evidence, publish private media, or reuse the previous automated acceptance accounts.
- Tester and independent witness sign the result template; update [M01](MANUAL_GATE_CHECKLIST.md) only after review. Other manual/pilot gates remain open independently.
