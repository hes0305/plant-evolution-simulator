/**
 * Build plugin: writes `sw.js`, a small service worker that stores every file of the built app in
 * the browser's cache, so the app opens and runs with no connection after the first visit.
 *
 * Strategy: all files are cached at install. Pages are fetched network-first (so a new version is
 * picked up when online) with the cached page as the offline fallback; hashed assets are served
 * cache-first. Each build gets its own cache name, and older caches are deleted on activation.
 * No external libraries or servers are involved.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Plugin } from 'vite';

export function swSource(cacheName: string, files: string[]): string {
  return `// Generated at build time by build/offlineCache.ts. Do not edit.
const CACHE = ${JSON.stringify(cacheName)};
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('plant-sim-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(Promise.race([fetch(req), timeout(4000)])
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); }
        return res;
      })
      .catch(() => caches.match('./index.html', { cacheName: CACHE }).then((r) => r || caches.match('./', { cacheName: CACHE }))));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
});
`;
}

export function offlineCache(): Plugin {
  let publicDir = '';
  return {
    name: 'plant-sim-offline-cache',
    apply: 'build',
    configResolved(c) { publicDir = c.publicDir; },
    generateBundle(_opts, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const pub = fs.existsSync(publicDir) ? fs.readdirSync(publicDir).filter((f) => fs.statSync(path.join(publicDir, f)).isFile()) : [];
      const files = [...new Set([...built, ...pub])].sort().map((f) => `./${f}`);
      const hash = crypto.createHash('sha256');
      for (const f of built) {
        const b = bundle[f];
        hash.update(f);
        hash.update(b.type === 'chunk' ? b.code : typeof b.source === 'string' ? b.source : Buffer.from(b.source));
      }
      for (const f of pub) hash.update(f).update(fs.readFileSync(path.join(publicDir, f)));
      const cacheName = `plant-sim-${hash.digest('hex').slice(0, 12)}`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(cacheName, [...new Set(['./', './index.html', ...files])]) });
    },
  };
}
