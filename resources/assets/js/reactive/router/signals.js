
// NEW
/* eslint-env browser */
"use strict";

// resources/assets/js/reactive/router/signals.js

/**
 * Router Signals
 * --------------
 * Provides reactive signals for the current route, parameters, and query.
 */

import { signal } from '../libs/reactivity.js'; // your existing tiny signals

// Internal singleton (installed by createRouter)
let _routeSig = null;

export function _installRouteSig(sig) { _routeSig = sig; }

export function useRoute() { return _routeSig; }
export function useParams() {
  const s = signal({});
  if (_routeSig) _routeSig.subscribe && _routeSig.subscribe((r)=> s.set(r.params || {}));
  return s;
}
export function useQuery() {
  const s = signal({});
  if (_routeSig) _routeSig.subscribe && _routeSig.subscribe((r)=> s.set(r.query || {}));
  return s;
}
