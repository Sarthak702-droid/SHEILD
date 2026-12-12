/* Build target. `vite build --mode native` produces the bundle packaged inside the Android
   app: the shell is served from the app itself, so every API call crosses to the SHIELD server
   origin, carries only the bearer token (never cookies) and there is no service worker.
   `npm run dev:native` serves the same shell from the development server instead, where the
   API is same-origin again (docs/ANDROID.md, "Develop on a phone"). */
export const nativeApp = import.meta.env.MODE === 'native';
/** SHIELD server origin; empty when the API is same-origin (the website, native development). */
export const apiOrigin = nativeApp && import.meta.env.PROD ? String(import.meta.env.VITE_SHIELD_API_ORIGIN || '').replace(/\/+$/, '') : '';
export const apiUrl = (path: string) => (path.startsWith('/api/') ? apiOrigin + path : path);
export const apiCredentials: RequestCredentials = apiOrigin ? 'omit' : 'same-origin';
/** Origin that serves the web application: the target of links opened from email. */
export const webOrigin = apiOrigin || location.origin;
