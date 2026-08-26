'use strict';

import { deepFreeze } from '../intelligence/support.js';

export const STYLE_PATCH_DELIVERY = Object.freeze({
  NOT_ADMITTED: 'notAdmitted', QUEUED: 'queued', RECEIVED: 'received', APPLYING: 'applying', APPLIED: 'applied', ACKNOWLEDGED: 'acknowledged', CONFLICTED: 'conflicted', ROLLED_BACK: 'rolledBack', REJECTED: 'rejected', OUTCOME_UNKNOWN: 'outcomeUnknown',
});

export class StylePatchJournal {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries || 100_000)); this.entries = new Map(); this.order = []; }
  record(id, state, metadata = {}) {
    const key = String(id);
    const previous = this.entries.get(key);
    const entry = Object.freeze({ id: key, state: String(state), createdAt: previous?.createdAt || Date.now(), updatedAt: Date.now(), attempts: (previous?.attempts || 0) + (state === STYLE_PATCH_DELIVERY.APPLYING ? 1 : 0), metadata: Object.freeze({ ...(previous?.metadata || {}), ...(metadata || {}) }) });
    if (!previous) { this.order.push(key); if (this.order.length > this.maxEntries) this.entries.delete(this.order.shift()); }
    this.entries.set(key, entry); return entry;
  }
  get(id) { return this.entries.get(String(id)) || null; }
  has(id) { return this.entries.has(String(id)); }
  list(options = {}) { const state = options.state; const limit = Math.max(1, Number(options.limit || 1000)); return deepFreeze(this.order.slice(-limit).reverse().map((id) => this.entries.get(id)).filter((entry) => entry && (!state || entry.state === state))); }
  snapshot() { const counts = {}; for (const entry of this.entries.values()) counts[entry.state] = (counts[entry.state] || 0) + 1; return deepFreeze({ entries: this.entries.size, counts, recent: this.list({ limit: 100 }) }); }
  clear() { this.entries.clear(); this.order.length = 0; }
}
export default StylePatchJournal;
