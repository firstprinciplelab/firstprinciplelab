'use strict';
import { deepFreeze, sha256 } from '../intelligence/support.js';
export class DesignSystemAuditTrail {
  constructor(options = {}) { this.maxEntries = Math.max(1, Number(options.maxEntries || 1_000_000)); this.entries = []; this.head = String(options.genesis || '0'.repeat(64)); }
  append(event, payload = {}, context = {}) { const entry = { sequence: this.entries.length + 1, event: String(event), payload: { ...payload }, actor: context.actor || null, tenant: context.tenant || null, at: new Date().toISOString(), previousHash: this.head }; entry.hash = sha256(entry); const frozen = deepFreeze(entry); this.entries.push(frozen); this.head = frozen.hash; if (this.entries.length > this.maxEntries) this.entries.splice(0, this.entries.length - this.maxEntries); return frozen; }
  verify() { let previous = this.entries[0]?.previousHash || '0'.repeat(64); const issues = []; for (const entry of this.entries) { const copy = { ...entry }; delete copy.hash; if (entry.previousHash !== previous || sha256(copy) !== entry.hash) issues.push({ code: 'CSS_DESIGN_AUDIT_CHAIN_INVALID', sequence: entry.sequence }); previous = entry.hash; } return deepFreeze({ ok: issues.length === 0, entries: this.entries.length, head: this.head, issues }); }
  list(options = {}) { const limit = Math.max(1, Number(options.limit || 1000)); return deepFreeze(this.entries.filter((entry) => !options.event || entry.event === options.event).slice(-limit)); }
}
export default DesignSystemAuditTrail;
