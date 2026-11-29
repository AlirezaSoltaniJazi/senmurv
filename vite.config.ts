import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import path from 'node:path';
import manifest from './manifest.json' with { type: 'json' };

// Translation catalogs (src/locales/<lang>/<namespace>.json) are lazy chunks
// too. Name them locale-<lang>-<namespace> so they never share a prefix with a
// code chunk — e.g. the 13 `tools.json` catalogs would otherwise all be
// `tools-<hash>.js`, indistinguishable from the in-page Tools chunk that
// tests/build/bundle-placement.test.ts locates by its `tools-` prefix.
function chunkFileName(chunk: { facadeModuleId: string | null }): string {
  const m = chunk.facadeModuleId?.match(/\/src\/locales\/([^/]+)\/([^/]+)\.json$/);
  return m ? `assets/locale-${m[1]}-${m[2]}-[hash].js` : 'assets/[name]-[hash].js';
}

export default defineConfig(({ mode }) => {
  const isLocal = mode === 'unpacked';
  const activeManifest = isLocal
    ? {
        ...manifest,
        name: `${manifest.name} - Local`,
        action: {
          ...manifest.action,
          default_title: `${manifest.action.default_title} (Local)`,
        },
      }
    : manifest;

  return {
    plugins: [react(), crx({ manifest: activeManifest })],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      // Sourcemaps only for the local/unpacked build — keeps the production
      // CWS zip small (~80% of the bundle is .map files otherwise) and avoids
      // shipping source structure to end users.
      sourcemap: isLocal,
      // MUST stay off. Vite's preload helper injects
      // `<link rel="modulepreload" href="assets/…">` into `document.head`, but
      // in a content script that is the HOST PAGE's document, so the relative
      // href resolves against the page's origin and 404s — three console errors
      // on every site where a Tools chunk first loads. The dynamic import
      // itself still resolves correctly against chrome-extension://, so the
      // only thing preloading buys us here is noise in someone else's console.
      // Extension assets are local files anyway, so there is no latency to hide.
      modulePreload: false,
      // CRXJS discovers all entry points from manifest.json (service_worker,
      // content_scripts, and the side_panel.default_path HTML), so no explicit
      // rollupOptions.input is needed.
      rollupOptions: {
        output: { chunkFileNames: chunkFileName },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      hmr: {
        port: 5174,
      },
    },
  };
});
