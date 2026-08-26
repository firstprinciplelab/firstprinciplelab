'use strict';

import { deepFreeze, fingerprint, randomId, redact } from '../support/safe.js';

export class SecurityQuarantineRegistry {
  constructor(options = {}) { if (!options.store) throw new TypeError('SecurityQuarantineRegistry requires a store.'); this.store = options.store; this.enabled = options.enabled !== false; this.defaultTtlMs = Math.max(1_000, Number(options.defaultTtlMs) || 60 * 60_000); this.fingerprintKey = options.fingerprintKey || null; this.audit = options.audit || null; this.cluster = options.cluster || null; this.stats = { added: 0, released: 0, matched: 0, misses: 0 }; }

  async quarantine(type, value, options = {}) {
    if (!this.enabled) return null;
    const fp = options.fingerprint || normalizeFingerprint(type, value, this.fingerprintKey);
    const now = Date.now();
    const record = deepFreeze({ id: options.id || randomId('quarantine'), type: String(type), fingerprint: fp, tenantId: options.tenantId || null, severity: options.severity || 'high', reason: options.reason || 'security_incident', incidentId: options.incidentId || null, source: options.source || 'security', createdAt: options.createdAt || new Date(now).toISOString(), expiresAt: options.expiresAt || new Date(now + (options.ttlMs || this.defaultTtlMs)).toISOString(), metadata: redact(options.metadata || {}) });
    await this.store.put(record); this.stats.added++;
    await this.audit?.record?.({ name: 'security.quarantine.added', category: 'incident', severity: record.severity, outcome: 'success', tenant: record.tenantId ? { id: record.tenantId } : null, evidence: record });
    if (options.publish !== false) await this.cluster?.publish?.('quarantine.added', record);
    return record;
  }

  async release(type, value, options = {}) { const fp = options.fingerprint || normalizeFingerprint(type, value, this.fingerprintKey); const removed = await this.store.delete(type, fp, options.tenantId || null); if (removed) { this.stats.released++; await this.audit?.record?.({ name: 'security.quarantine.released', category: 'incident', severity: 'info', outcome: 'success', evidence: { type, fingerprint: fp, tenantId: options.tenantId || null } }); if (options.publish !== false) await this.cluster?.publish?.('quarantine.released', { type, fingerprint: fp, tenantId: options.tenantId || null }); } return removed; }

  async match(type, value, options = {}) { if (!this.enabled || !value) return null; const fp = options.fingerprint || normalizeFingerprint(type, value, this.fingerprintKey); const row = await this.store.get(type, fp, options.tenantId || null); this.stats[row ? 'matched' : 'misses']++; return row; }

  async matchContext(context = {}) {
    const tenantId = context.tenant?.id || null;
    const candidates = [
      ['tenant', context.tenant?.fingerprint || context.tenant?.id],
      ['subject', context.subject?.fingerprint || context.subject?.id],
      ['actor', context.actor?.fingerprint || context.actor?.id],
      ['ip', context.network?.ipFingerprint || context.network?.ip],
      ['device', context.device?.fingerprint || context.device?.id],
      ['token', context.token?.fingerprint || context.token?.jti],
      ['session', context.session?.fingerprint || context.session?.id],
    ];
    for (const [type, value] of candidates) { if (!value) continue; const row = await this.match(type, value, { tenantId, fingerprint: looksFingerprint(value) ? value : undefined }); if (row) return row; }
    return null;
  }

  async applyRemote(type, payload) { if (type === 'quarantine.added') return await this.store.put(payload); if (type === 'quarantine.released') return await this.store.delete(payload.type, payload.fingerprint, payload.tenantId); return false; }
  async list(options = {}) { return await this.store.list?.(options) || []; }
  async health() { const store = await this.store.health?.() || { ok: true }; return { ok: store.ok !== false, ready: store.ready !== false, live: store.live !== false, enabled: this.enabled, distributed: this.store.distributed === true, store, stats: { ...this.stats } }; }
  snapshot() { return { enabled: this.enabled, defaultTtlMs: this.defaultTtlMs, store: this.store.snapshot?.() || { distributed: this.store.distributed === true }, stats: { ...this.stats } }; }
  async close() { await this.store.close?.(); }
}
function normalizeFingerprint(type, value, key) { if (looksFingerprint(value)) return String(value); return fingerprint(value, { key, domain: `rawnode:security:quarantine:${type}:v1` }); }
function looksFingerprint(value) { return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value); }
export default SecurityQuarantineRegistry;
