
"use strict";
import fs from "fs";
import EventEmitter from "events";

// moved import for fs// moved import for EventEmitter

function diffMaps(oldMap, newMap) {
  const added = {};
  const changed = {};
  const removed = {};
  const keys = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);
  keys.forEach((k) => {
    const a = oldMap[k];
    const b = newMap[k];
    if (a === undefined && b !== undefined) { added[k] = b; }
    else if (a !== undefined && b === undefined) { removed[k] = a; }
    else if (a !== b) { changed[k] = { from: a, to: b }; }
  });
  return { added, changed, removed };
}

function watch(paths, opts, reloadFn) {
  const ee = new EventEmitter();
  const debounceMs = (opts && typeof opts.debounceMs === "number") ? opts.debounceMs : 100;
  const atomicSwap = opts && opts.atomicSwap !== undefined ? !!opts.atomicSwap : true;

  const timers = new Map();
  const watchers = [];

  function schedule(p) {
    if (timers.has(p)) clearTimeout(timers.get(p));
    const t = setTimeout(async () => {
      timers.delete(p);
      try {
        const { oldEnv, newEnv } = await reloadFn();
        const d = diffMaps(oldEnv, newEnv);
        if (atomicSwap === true) {
          // (nothing special to do here beyond reloading in one commit in reloadFn)
        }
        ee.emit("reload", { diff: d, env: newEnv });
      } catch (e) {
        ee.emit("error", e);
      }
    }, debounceMs);
    timers.set(p, t);
  }

  const arr = Array.isArray(paths) ? paths : [paths];
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    try {
      const w = fs.watch(p, () => schedule(p));
      watchers.push(w);
    } catch (e) {
      ee.emit("error", e);
    }
  }

  ee.close = function() {
    for (const w of watchers) try { w.close(); } catch(_) {}
    for (const t of timers.values()) clearTimeout(t);
    watchers.length = 0; timers.clear();
  };

  return ee;
}

export default { watch };

