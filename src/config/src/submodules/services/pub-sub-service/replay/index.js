'use strict';

// src/submodules/services/pub-sub-service/replay/index.js

// Per-topic bounded replay cache (size and/or TTL)
function nowMs() { return Date.now(); }

function ReplayCache(opts) {
  const o = opts || {};
  this.size = typeof o.size === 'number' && o.size > 0 ? (o.size | 0) : 0;
  this.ttlMs = typeof o.ttlMs === 'number' && o.ttlMs > 0 ? (o.ttlMs | 0) : 0;
  this.map = new Map(); // topic -> [{ts, msg}, ...]
}

ReplayCache.prototype.push = function push(topic, envelope) {
  if (this.size === 0 && this.ttlMs === 0) {
    return;
  }
  if (this.map.has(topic) === false) {
    this.map.set(topic, []);
  }
  const arr = this.map.get(topic);
  arr.push({ ts: nowMs(), msg: envelope });
  if (this.size > 0 && arr.length > this.size) {
    arr.splice(0, arr.length - this.size);
  }
  if (this.ttlMs > 0) {
    const cutoff = nowMs() - this.ttlMs;
    while (arr.length > 0 && arr[0].ts < cutoff) {
      arr.shift();
    }
  }
};

ReplayCache.prototype.flushToSubscriber = function flushToSubscriber(patternMatchFn, enqueueFn) {
  // Iterate all topics; if match, enqueue their buffered messages in order
  const entries = this.map.entries();
  let step = entries.next();
  while (step.done === false) {
    const topic = step.value[0];
    const arr = step.value[1];
    const m = patternMatchFn(topic);
    if (m && m.ok === true) {
      for (let i = 0; i < arr.length; i += 1) {
        enqueueFn(topic, arr[i].msg, m.params, /*isReplay*/ true);
      }
    }
    step = entries.next();
  }
};

export default ReplayCache;
export { ReplayCache };


