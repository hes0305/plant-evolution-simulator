/** Web Worker entry: runs the simulation engine off the page's main thread. */
import { EngineHost } from './host';
import type { FromWorker, ToWorker } from './protocol';

// Typed by hand: the app compiles against the DOM library, which clashes with the WebWorker one.
const scope = self as unknown as { postMessage(m: FromWorker): void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null };
const host = new EngineHost((m: FromWorker) => scope.postMessage(m), {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
});
scope.onmessage = (e: MessageEvent<ToWorker>) => host.handle(e.data);
scope.postMessage({ type: 'ready' } satisfies FromWorker);
