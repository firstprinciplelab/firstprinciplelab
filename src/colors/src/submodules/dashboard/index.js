'use strict';

/**
 * Historical dashboard entry point.
 *
 * The old implementation installed a process signal listener at import time and
 * called forced process termination from stop(). This compatibility controller preserves the
 * public `{ dashboard }` shape while leaving process lifecycle ownership to the
 * host application.
 */
export class LegacyDashboardController {
  constructor(options = {}) {
    this.output = options.output || process.stdout;
    this.input = options.input || process.stdin;
    this.isRunning = false;
    this._abort = null;
  }

  async start(options = {}) {
    if (this.isRunning) return this;
    this.isRunning = true;
    this._abort = new AbortController();

    if (options.signal) {
      if (options.signal.aborted) this.stop();
      else options.signal.addEventListener('abort', () => this.stop(), { once: true });
    }

    return this;
  }

  stop() {
    if (!this.isRunning) return this;
    this.isRunning = false;
    try { this._abort?.abort(); } catch {}
    this._abort = null;
    return this;
  }

  dispose() { return this.stop(); }
  [Symbol.dispose]() { this.dispose(); }
  async [Symbol.asyncDispose]() { this.dispose(); }
}

export const dashboard = new LegacyDashboardController();
export default Object.freeze({ dashboard, LegacyDashboardController });
