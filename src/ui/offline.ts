/**
 * Offline cache registration (see build/offlineCache.ts). Some hosts cannot offer one, for example
 * a page embedded in a sandboxed frame; the app still works online there, and the Status tab says
 * why the cache is unavailable.
 */
import { useSyncExternalStore } from 'react';

export interface OfflineState { status: 'checking' | 'ready' | 'unavailable' | 'dev'; detail: string }

let current: OfflineState = { status: 'checking', detail: 'Checking whether this page can store the app for offline use.' };
const listeners = new Set<() => void>();
const set = (s: OfflineState) => { current = s; listeners.forEach((l) => l()); };

export function registerOfflineCache(): void {
  if (!import.meta.env.PROD) { set({ status: 'dev', detail: 'The offline cache is part of the built app only (npm run build).' }); return; }
  try {
    if (!window.isSecureContext) { set({ status: 'unavailable', detail: 'An offline cache needs a secure page (https or localhost).' }); return; }
    if (!('serviceWorker' in navigator)) { set({ status: 'unavailable', detail: 'This browser, or the page hosting the app, does not allow offline caching (no service workers).' }); return; }
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then(() => navigator.serviceWorker.ready)
      .then(() => set({ status: 'ready', detail: 'All app files are stored in this browser. The app opens and runs with no connection.' }))
      .catch((e: unknown) => set({ status: 'unavailable', detail: `The page hosting the app does not allow an offline cache (${e instanceof Error ? e.message : String(e)}).` }));
  } catch (e) {
    set({ status: 'unavailable', detail: `The page hosting the app does not allow an offline cache (${e instanceof Error ? e.message : String(e)}).` });
  }
}

export function useOffline(): OfflineState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current);
}
