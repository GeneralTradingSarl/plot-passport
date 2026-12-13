import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// The public pages written by scripts/prerender.mjs, kept for offline use too.
const PAGES = ['', 'check/', 'verify/', 'docs/', 'privacy/'];

// Writes sw.js after the build with the list of every file to keep for offline use.
function serviceWorker() {
  let base = '/';
  return {
    name: 'plot-passport-sw',
    apply: (_, env) => env.command === 'build' && !env.isSsrBuild,
    // After Vite's own steps, which drop the JavaScript stubs of style-only chunks from the bundle.
    enforce: 'post',
    configResolved(c) { base = c.base; },
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(f => !f.endsWith('.map'));
      const extra = [...PAGES, ...PAGES.map(p => 'fr/' + p), 'manifest.webmanifest', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
      const list = [...new Set(extra.concat(files))].map(f => base + f);
      const version = pkg.version + '-' + Date.now().toString(36);
      const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version).replace('__FILES__', JSON.stringify(list)).replace('__BASE__', base);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    }
  };
}

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? (process.env.BASE_PATH || '/plot-passport/') : '/',
  plugins: [preact(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1200 },
  server: { port: 5207, strictPort: true }
}));
