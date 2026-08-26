
'use strict';

// resources/assets/js/rawnode-css-reactive/domBatch.js

import { schedule } from "./scheduler.js";

const queue = new Set();
let pending = false;

function flush() {
  pending = false;
  const tasks = Array.from(queue);
  queue.clear();

  for (let i = 0; i < tasks.length; i++) {
    try { tasks[i](); } catch {}
  }
}

/**
 * Batch DOM writes to the next scheduled tick (raf by default).
 * This avoids layout thrash when many bindings update together.
 */
export function domBatch(fn) {
  queue.add(fn);
  if (!pending) {
    pending = true;
    schedule(flush);
  }
}
