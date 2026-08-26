'use strict';

function settle(result) {
  if (result && typeof result.then === 'function') result.catch(() => {});
}

export class HeartbeatManager {
  constructor(options = {}) {
    this.intervalMs = Math.max(0, Number(options.intervalMs) || 0);
    this.timeoutMs = Math.max(1, Number(options.timeoutMs) || Math.max(1000, this.intervalMs * 2));
    this.unrefTimers = options.unrefTimers === true;
    this.entries = new Map();
  }

  start(key, sendPing, onTimeout) {
    this.stop(key);
    if (!this.intervalMs) return () => {};

    const entry = { lastPong: Date.now(), timer: null, timedOut: false };
    entry.timer = setInterval(() => {
      if (entry.timedOut) return;

      const now = Date.now();
      if (now - entry.lastPong > this.timeoutMs) {
        entry.timedOut = true;
        clearInterval(entry.timer);
        this.entries.delete(key);
        try { settle(onTimeout?.()); } catch {}
        return;
      }

      try { settle(sendPing?.(now)); } catch {}
    }, this.intervalMs);

    if (this.unrefTimers) entry.timer.unref?.();
    this.entries.set(key, entry);
    return () => this.stop(key);
  }

  pong(key) {
    const entry = this.entries.get(key);
    if (entry && !entry.timedOut) entry.lastPong = Date.now();
  }

  stop(key) {
    const entry = this.entries.get(key);
    if (!entry) return false;
    clearInterval(entry.timer);
    this.entries.delete(key);
    return true;
  }

  ref() {
    for (const entry of this.entries.values()) entry.timer?.ref?.();
    return this;
  }

  unref() {
    for (const entry of this.entries.values()) entry.timer?.unref?.();
    return this;
  }

  close() {
    for (const key of Array.from(this.entries.keys())) this.stop(key);
  }

  snapshot() {
    return { active: this.entries.size, intervalMs: this.intervalMs, timeoutMs: this.timeoutMs };
  }
}

export default HeartbeatManager;
