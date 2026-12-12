import {rmSync} from 'node:fs';
import path from 'node:path';
import {defineConfig, loadEnv, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';

/* Preload the public landing chunk from index.html so a first-time visitor downloads it
   in parallel with the application entry instead of after the cached-session check. The
   service worker precaches every /assets file anyway, so field devices pay nothing extra. */
function preloadLanding(): Plugin {
  return {
    name: 'shield-preload-landing',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const chunk = Object.values(ctx.bundle ?? {}).find(
          (item) => item.type === 'chunk' && item.facadeModuleId?.endsWith('/landing/Landing.tsx'),
        );
        if (!chunk || chunk.type !== 'chunk') return [];
        const css = chunk.viteMetadata?.importedCss ? [...chunk.viteMetadata.importedCss] : [];
        return [
          {tag: 'link', attrs: {rel: 'modulepreload', href: '/' + chunk.fileName}, injectTo: 'head'},
          ...css.map((file) => ({tag: 'link', attrs: {rel: 'preload', as: 'style', href: '/' + file}, injectTo: 'head' as const})),
        ];
      },
    },
  };
}

const NATIVE_OUT = 'dist-native';
/* Public files that only the website needs; the Android app never requests them. */
const WEB_ONLY = ['media', 'og.png', 'robots.txt', 'sitemap.xml', 'manifest.webmanifest'];

/** The server the Android app talks to: an exact HTTPS origin, the same rule the backend applies to itself. */
function nativeApiOrigin(mode: string): string {
  const value = (loadEnv(mode, process.cwd(), 'VITE_SHIELD_').VITE_SHIELD_API_ORIGIN || '').replace(/\/+$/, '');
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    /* reported below */
  }
  if (!url || url.protocol !== 'https:' || url.origin !== value) {
    throw new Error(
      'Native builds need VITE_SHIELD_API_ORIGIN set to the HTTPS origin of the SHIELD server, ' +
        'for example VITE_SHIELD_API_ORIGIN=https://shield.example.org npm run build:native',
    );
  }
  return value;
}

/* The Android app serves this bundle from inside the APK, so no server header can carry the
   policy the website gets from vercel.json. The same policy travels in the document instead,
   with the API origin as the only extra place the app may connect to. */
function nativeShell(apiOrigin: string, authOrigin: string): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' blob: data: https://tile.openstreetmap.org https://a.tile.openstreetmap.org https://b.tile.openstreetmap.org https://c.tile.openstreetmap.org",
    `connect-src 'self' ${apiOrigin} ${authOrigin}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
  let outDir = NATIVE_OUT;
  return {
    name: 'shield-native-shell',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const webOnly = /^\s*<(?:link rel="(?:canonical|manifest)"|meta (?:property="og:|name="twitter:))[^>]*>\n/gm;
        return {
          html: html.replace(webOnly, '').replace(/^\s*<script type="application\/ld\+json">[\s\S]*?<\/script>\n/m, ''),
          tags: [{tag: 'meta', attrs: {'http-equiv': 'Content-Security-Policy', content: policy}, injectTo: 'head-prepend'}],
        };
      },
    },
    closeBundle() {
      for (const name of WEB_ONLY) rmSync(path.join(outDir, name), {recursive: true, force: true});
    },
  };
}

export default defineConfig(({mode, command}) => {
  const server = {proxy: {'/api': 'http://127.0.0.1:4180'}};
  if (mode !== 'native') return {plugins: [react(), preloadLanding()], server};
  // `npm run dev:native`: the app shell served for a phone on USB, with the API proxied same-origin.
  if (command === 'serve') return {plugins: [react()], server};
  const env = loadEnv(mode, process.cwd(), 'VITE_SHIELD_');
  // Sign-in talks to the identity provider directly. Without its origin the policy allows any
  // HTTPS host for connections only; scripts, styles and frames stay limited to the app itself.
  const authOrigin = env.VITE_SHIELD_AUTH_ORIGIN ? new URL(env.VITE_SHIELD_AUTH_ORIGIN).origin : 'https:';
  return {
    plugins: [react(), nativeShell(nativeApiOrigin(mode), authOrigin)],
    build: {outDir: NATIVE_OUT, emptyOutDir: true},
  };
});
