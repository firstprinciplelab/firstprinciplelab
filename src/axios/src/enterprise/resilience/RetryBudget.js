'use strict';

export class RetryBudget {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.ratio = Number.isFinite(Number(options.ratio)) ? Math.max(0, Math.min(1, Number(options.ratio))) : 0.2;
    this.minRetries = Math.max(0, Number(options.minRetries) || 10);
    this.windowMs = Math.max(100, Number(options.windowMs) || 10_000);
    this.origins = new Map();
  }

  recordInitial(origin) { this._state(origin).initial.push(Date.now()); this._prune(origin); }
  allowRetry(origin) {
    if (!this.enabled) return true;
    const state = this._state(origin);
    this._prune(origin);
    const allowance = Math.max(this.minRetries, Math.floor(state.initial.length * this.ratio));
    if (state.retries.length >= allowance) return false;
    state.retries.push(Date.now());
    return true;
  }
  _state(origin) {
    const key = String(origin);
    let state = this.origins.get(key);
    if (!state) { state = { initial: [], retries: [] }; this.origins.set(key, state); }
    return state;
  }
  _prune(origin) {
    const state = this._state(origin);
    const cutoff = Date.now() - this.windowMs;
    while (state.initial[0] < cutoff) state.initial.shift();
    while (state.retries[0] < cutoff) state.retries.shift();
  }
  snapshot() {
    const output = {};
    for (const origin of this.origins.keys()) { this._prune(origin); const state = this.origins.get(origin); output[origin] = { initial: state.initial.length, retries: state.retries.length }; }
    return { enabled: this.enabled, ratio: this.ratio, minRetries: this.minRetries, windowMs: this.windowMs, origins: output };
  }
}
