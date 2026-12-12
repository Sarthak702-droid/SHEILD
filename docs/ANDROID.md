# SHIELD Android app

The Android app is the field half of SHIELD in a native shell: report capture, receipts, assigned
tasks and sync for reporters, inspectors and contractors. Review, access and settings consoles
stay on the website. It is the same React code as the web app, built in a `native` mode and
packaged with [Capacitor](https://capacitorjs.com/) under `frontend/android/`.

## How it differs from the website

| | Website | Android app |
| :--- | :--- | :--- |
| Shell | Served by the SHIELD server, cached by the service worker | Packaged inside the APK, no service worker |
| API calls | Same origin, cookie or bearer token | Cross-origin to the SHIELD server, bearer token only |
| Sign-in | Google, email code, password | Email code, password |
| Session | Ends with the browser session | Kept in app-private storage until sign-out |
| Photos | Browser file chooser | A camera control plus the gallery chooser |
| Workspaces | Field and console | Field only |

Local records, the outbox, idempotent retries and the English/Odia field shell are unchanged:
they are the same `frontend/src/offline.ts` and `frontend/src/i18n.ts`.

Google sign-in is left out because Google refuses sign-in inside an embedded web view. An email
code reaches any existing account, including one that was created with Google.

## Interface

The app has its own chrome; the website's header and navigation are not rendered in it.
Components are in `frontend/src/native-shell.tsx`, styles in `frontend/src/native.css` (every
rule scoped to `.native-app`, tokens from `frontend/src/style.css`).

| Part | Behaviour |
| :--- | :--- |
| App bar | One 56 px row: mark, site name, connection pill (opens Sync, shows the pending count), account button |
| Bottom tabs | Home, My tasks (assignees), Report (reporters), My reports, Sync with a pending badge |
| Home | The next action first (tasks for assignees, Report dust otherwise), then what waits on this phone, field readiness and the three latest local reports. Every figure is read from the device |
| Account sheet | Account security, help, privacy, language and sign-out. Android back closes it |
| Photos | Two tap targets, camera and gallery, instead of a file field |
| Field readiness | Full card on Home and Sync; elsewhere a one-line reminder only while the phone is not prepared |

Review notes for changes: touch targets stay at 48 px or more, status is never colour alone,
motion is 140 to 260 ms and off under reduced motion, and the demonstration notice stays on
every screen.

## Server setting

The app's shell has the fixed origin `https://localhost`, so its requests reach the server
cross-origin. The server refuses them until the deployment names that origin:

```
SHIELD_NATIVE_ORIGINS=https://localhost
```

Set it next to `ALLOWED_ORIGINS` (which stays the single published site origin) and redeploy.
Only app shell origins are accepted in this variable. A request from the shell origin is
answered with CORS for that origin and no credentials, any cookie on it is ignored, and it must
carry the bearer token and the session's CSRF token like every other mutation. Without the
variable nothing changes for the website. `backend/tests/test_native_origin.py` and
`test_app_shell_origin_sends_reports_by_bearer_and_never_by_cookie` in
`backend/tests/test_supabase.py` hold this contract.

The server must run with `AUTH_MODE=supabase`. Local demo sign-in is a same-origin cookie and
the app reports that it cannot use it.

## Build

Requirements: Node 24, JDK 21, Android SDK with platform 37 (`ANDROID_HOME` set).

```bash
cd frontend
npm ci
VITE_SHIELD_API_ORIGIN=https://your-shield-server.example \
VITE_SHIELD_AUTH_ORIGIN=https://PROJECT_REF.supabase.co \
npm run android:apk
```

The APK is written to `frontend/android/app/build/outputs/apk/debug/app-debug.apk`; install it
with `adb install -r` on a device with USB debugging enabled.

- `VITE_SHIELD_API_ORIGIN` (required) is the HTTPS origin of the SHIELD server. The build stops
  without it.
- `VITE_SHIELD_AUTH_ORIGIN` (recommended) is the Supabase project origin. With it the app's
  content security policy allows connections to exactly those two hosts; without it, to any
  HTTPS host.
- `npm run build:native` builds only the web bundle into `frontend/dist-native/`;
  `npm run android:sync` also copies it into the Android project.

The application ID is `io.github.sarthak702droid.shield` (`frontend/capacitor.config.ts` and
`frontend/android/app/build.gradle`). Change it before the first store release if the project
gets its own domain; it cannot change afterwards.

## Develop on a phone

To run the app shell on a phone against the local demo stack, without touching a hosted server:

```bash
scripts/run-local.sh                      # local SHIELD on 127.0.0.1:4180 (demo accounts)
cd frontend
npm run dev:native                        # app shell on 127.0.0.1:5173, API proxied to 4180
SHIELD_ANDROID_DEV_URL=http://localhost:5173 npx cap sync android
(cd android && ./gradlew assembleDebug)
adb reverse tcp:5173 tcp:5173             # the phone's localhost:5173 is this computer's
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

In this mode the app loads the shell from the development server over the USB cable, so edits
reload on the phone and the API is same-origin: local demo sign-in works, with the accounts in
`.runtime/demo-accounts.json`. The phone must stay connected, and `adb reverse` has to be
repeated after reconnecting it. An APK built this way is for development only; run
`npm run android:apk` without `SHIELD_ANDROID_DEV_URL` to get the packaged app back.

## Release

`assembleDebug` signs with the local debug key and is for testing only. For a release build
create an upload keystore outside the repository, then:

```bash
cd frontend/android
./gradlew bundleRelease
```

and sign the bundle with that keystore (Android Studio: Build > Generate Signed App Bundle).
Raise `versionCode` in `frontend/android/app/build.gradle` for every upload. No keystore or
password belongs in the repository.

## Verification

- `frontend/tests/native-shell.spec.ts` builds the native bundle and drives it in Chromium
  against stubbed server and identity-provider origins: sign-in by email code, bearer-only
  cross-origin calls, field readiness without a service worker, session kept across a restart,
  camera control present, consoles pointed to the website.
- Backend: `scripts/check_access.py --suite backend` includes the app shell origin tests.

## Known limits

- Photos larger than 5 MB are refused, as on the website. Recent phone cameras can exceed that
  at full resolution; lower the camera resolution until the limit or the capture path changes.
- An invitation email link opens the website, not the app. Accept the invitation there, then
  sign in to the app with the same email address.
- Android only. An iOS project can be added with `npx cap add ios` on a Mac.
