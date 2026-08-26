
'use strict';

// resources/assets/js/rawnode-css-reactive/autoDispose.js

const map = new WeakMap();
let mo = null;

function sweep(node) {
  if (!node) return;

  // Only elements can be WeakMap keys we stored
  if (node.nodeType === 1) {
    const set = map.get(node);
    if (set) {
      for (const fn of set) {
        try { fn(); } catch {}
      }
      map.delete(node);
    }

    // Sweep descendants
    if (node.querySelectorAll) {
      const els = node.querySelectorAll("*");
      for (let i = 0; i < els.length; i++) {
        const s = map.get(els[i]);
        if (s) {
          for (const fn of s) {
            try { fn(); } catch {}
          }
          map.delete(els[i]);
        }
      }
    }
  }
}

function ensureObserver() {
  if (mo) return;
  if (typeof MutationObserver !== "function") return;
  if (typeof document === "undefined" || !document.documentElement) return;

  mo = new MutationObserver((muts) => {
    for (let i = 0; i < muts.length; i++) {
      const removed = muts[i].removedNodes;
      for (let j = 0; j < removed.length; j++) {
        sweep(removed[j]);
      }
    }
  });

  mo.observe(document.documentElement, { childList: true, subtree: true });
}

/**
 * Registers a cleanup to run automatically when `el` is removed from the DOM.
 * Returns an "unsubscribe" that removes the cleanup from the registry.
 */
export function autoDispose(el, cleanup) {
  if (!el || typeof cleanup !== "function") return () => {};
  ensureObserver();

  let set = map.get(el);
  if (!set) {
    set = new Set();
    map.set(el, set);
  }

  set.add(cleanup);

  return () => {
    try { set.delete(cleanup); } catch {}
  };
}
