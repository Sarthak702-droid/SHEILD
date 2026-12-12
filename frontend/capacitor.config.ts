import type {CapacitorConfig} from '@capacitor/cli';

/* SHIELD field app for Android. The web bundle from `npm run build:native` is packaged in
   the APK and talks to the SHIELD server over HTTPS with a bearer token; see docs/ANDROID.md. */
const config: CapacitorConfig = {
  appId: 'io.github.sarthak702droid.shield',
  appName: 'SHIELD',
  webDir: 'dist-native',
  // Civic ink behind the system bars, matching the strip at the top of every screen.
  backgroundColor: '#142B3B',
  android: {
    // Evidence capture must not depend on a WebView older than the one the web app is tested on.
    minWebViewVersion: 100,
  },
  // Development on a phone only (docs/ANDROID.md): load the shell from the development server
  // through `adb reverse` instead of the packaged bundle. Never set for a build that ships.
  ...(process.env.SHIELD_ANDROID_DEV_URL ? {server: {url: process.env.SHIELD_ANDROID_DEV_URL, cleartext: true}} : {}),
  plugins: {
    // Light status-bar text on the ink background.
    SystemBars: {style: 'DARK'},
  },
};

export default config;
