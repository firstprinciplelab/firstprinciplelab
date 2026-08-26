'use strict';

// resources/assets/js/rawnode-css-reactive/watch.js

import { schedule } from "./scheduler.js";

function getEffect() {
  // Common places a user might expose it (including your shims)
  const g = globalThis;
  return (
    g.createEffect ||

    // RawNodeReactive (Camel)
    (g.RawNodeReactive && (g.RawNodeReactive.createEffect || g.RawNodeReactive.effect)) ||

    // RawnodeReactive (lowercase n – seen in some bundles)
    (g.RawnodeReactive && (g.RawnodeReactive.createEffect || g.RawnodeReactive.effect)) ||

    // effect-shim UMD namespace
    (g.rawnodeReactiveEffect && (g.rawnodeReactiveEffect.createEffect || g.rawnodeReactiveEffect.effect)) ||

    null
  );
}


let _watchImpl = null;

/**
 * Plug in your own reactive system.
 * Signature: (getter, onValue, { el, equals }) => cleanup()
 */
export function configureWatcher(fn) {
  _watchImpl = (typeof fn === "function") ? fn : null;
}

export function watch(getter, onValue, opts = {}) {
  const impl = _watchImpl || defaultWatch;
  return impl(getter, onValue, opts);
}

function defaultWatch(getter, onValue, opts) {
  const equals = opts.equals || Object.is;
  const el = opts.el || null;

  const effect = getEffect();
  if (typeof effect === "function") {
    let stopped = false;
    let init = true;
    let prev;

    const stop = effect(() => {
      if (stopped) return;
      if (el && el.isConnected === false) return;

      let next;
      try { next = getter(); } catch { return; }

      if (init || !equals(next, prev)) {
        init = false;
        prev = next;
        onValue(next);
      }
    });

    return () => {
      stopped = true;
      if (typeof stop === "function") {
        try { stop(); } catch {}
      }
    };
  }

  // Fallback: poll (raf/timeout scheduler)
  let disposed = false;
  let init = true;
  let prev;

  const tick = () => {
    if (disposed) return;
    if (el && el.isConnected === false) return;

    let next;
    try { next = getter(); } catch {
      schedule(tick);
      return;
    }

    if (init || !equals(next, prev)) {
      init = false;
      prev = next;
      onValue(next);
    }

    schedule(tick);
  };

  tick();

  return () => { disposed = true; };
}
