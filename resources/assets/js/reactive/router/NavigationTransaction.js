
'use strict';

import { createId, now, throwIfAborted } from '../internal/utils.js';

export class NavigationTransaction {
  constructor(router, target, options = {}) {
    this.router = router; this.id = options.id || createId('navigation'); this.target = target; this.source = options.source || 'programmatic'; this.replace = options.replace === true;
    this.controller = new AbortController(); this.signal = this.controller.signal; this.startedAt = now(); this.phase = 'created'; this.state = 'pending'; this.match = null; this.data = null; this.assetTransaction = null; this.scope = null; this.cleanup = [];
    if (options.signal) { if (options.signal.aborted) this.abort(options.signal.reason); else options.signal.addEventListener('abort', () => this.abort(options.signal.reason), { once: true }); }
  }
  setPhase(phase) { this.assertCurrent(); this.phase = phase; this.router.emit('navigation:phase', this, phase); return this; }
  assertCurrent() { throwIfAborted(this.signal); if (this.router.activeNavigation !== this) throw new Error(`Navigation ${this.id} is stale.`); }
  defer(fn) { if (typeof fn === 'function') this.cleanup.push(fn); return fn; }
  abort(reason = new Error('Navigation superseded.')) { if (!this.signal.aborted) this.controller.abort(reason); this.state = 'aborted'; }
  async rollback() { if (this.state === 'committed') return; this.state = this.signal.aborted ? 'aborted' : 'failed'; await this.assetTransaction?.rollback?.(); await this.scope?.close?.(this.signal.reason); for (const cleanup of this.cleanup.reverse()) { try { await cleanup(); } catch {} } }
  commit() { this.assertCurrent(); this.state = 'committed'; this.phase = 'committed'; this.endedAt = now(); }
  snapshot() { return { id: this.id, target: String(this.target), source: this.source, phase: this.phase, state: this.state, durationMs: (this.endedAt ?? now()) - this.startedAt, route: this.match?.route?.name || this.match?.route?.path || null }; }
}
