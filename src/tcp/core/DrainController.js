'use strict';

export class DrainController {
  constructor() { this.active = new Set(); this.draining = false; this.waiters = []; }
  track(promise) { const tracked = Promise.resolve(promise); this.active.add(tracked); tracked.finally(() => { this.active.delete(tracked); if (!this.active.size) this._resolve(); }); return tracked; }
  begin() { this.draining = true; return this; }
  waitForIdle() { if (!this.active.size) return Promise.resolve(); return new Promise((resolve) => this.waiters.push(resolve)); }
  _resolve() { for (const resolve of this.waiters.splice(0)) resolve(); }
  snapshot() { return { draining: this.draining, active: this.active.size }; }
}
export default DrainController;
