
'use strict';

export function detectRuntimeCapabilities() {
  return Object.freeze({
    dom: typeof document !== 'undefined', window: typeof window !== 'undefined', server: typeof process !== 'undefined' && !!process.versions?.node,
    fetch: typeof fetch === 'function', streams: typeof ReadableStream === 'function', webSocket: typeof WebSocket === 'function', worker: typeof Worker === 'function',
    serviceWorker: typeof navigator !== 'undefined' && 'serviceWorker' in navigator, indexedDB: typeof indexedDB !== 'undefined', broadcastChannel: typeof BroadcastChannel === 'function',
    intersectionObserver: typeof IntersectionObserver === 'function', resizeObserver: typeof ResizeObserver === 'function', mutationObserver: typeof MutationObserver === 'function',
    requestIdleCallback: typeof requestIdleCallback === 'function', viewTransitions: typeof document !== 'undefined' && typeof document.startViewTransition === 'function',
    trustedTypes: typeof trustedTypes !== 'undefined', adoptedStyleSheets: typeof Document !== 'undefined' && 'adoptedStyleSheets' in Document.prototype,
    crypto: !!globalThis.crypto, structuredClone: typeof structuredClone === 'function', asyncDispose: typeof Symbol.asyncDispose === 'symbol',
  });
}
