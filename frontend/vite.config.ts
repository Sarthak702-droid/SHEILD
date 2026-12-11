import {defineConfig, type Plugin} from 'vite';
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

export default defineConfig({plugins: [react(), preloadLanding()], server: {proxy: {'/api': 'http://127.0.0.1:4180'}}});
