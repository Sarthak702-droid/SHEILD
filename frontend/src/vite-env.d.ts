/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Native builds only: HTTPS origin of the SHIELD server the app talks to. */
  readonly VITE_SHIELD_API_ORIGIN?: string;
}
