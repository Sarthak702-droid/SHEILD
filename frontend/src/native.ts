import {App} from '@capacitor/app';
import {Capacitor} from '@capacitor/core';

/* Android back: walk the in-app history, and leave the app in the background from the first
   screen instead of doing nothing. Navigation guards (unsaved capture) run through popstate. */
export function startNativeShell() {
  if (!Capacitor.isNativePlatform()) return;
  void App.addListener('backButton', ({canGoBack}) => {
    if (canGoBack) history.back();
    else void App.minimizeApp();
  });
}
