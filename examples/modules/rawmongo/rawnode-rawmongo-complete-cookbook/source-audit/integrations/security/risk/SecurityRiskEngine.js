'use strict';

import { deepFreeze, fingerprint, normalizeSeverity, nowMs, redact, SEVERITY_WEIGHT } from '../support/safe.js';

export class SecurityRiskEngine {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.maxPrincipals = Math.max(1, Number(options.maxPrincipals) || 100_000);
    this.decayHalfLifeMs = Math.max(1_000, Number(options.decayHalfLifeMs) || 15 * 60_000);
    this.retentionMs = Math.max(this.decayHalfLifeMs, Number(options.retentionMs) || 24 * 60 * 60_000);
    this.challengeAt = bounded(options.challengeAt, 55);
    this.denyAt = Math.max(this.challengeAt, bounded(options.denyAt, 80));
    this.quarantineAt = Math.max(this.denyAt, bounded(options.quarantineAt, 95));
    this.clock = options.clock || Date;
    this.fingerprintKey = options.fingerprintKey || null;
    this.records = new Map();
    this.maxSignalsPerPrincipal = Math.max(1, Number(options.maxSignalsPerPrincipal) || 100);
    this.stats = { signals: 0, principals: 0, challenges: 0, denies: 0, quarantines: 0, evicted: 0 };
  }

  principal(value) {
    if (!value) return 'anonymous';
    if (typeof value === 'string') return value;
    return value.subject?.fingerprint
      || value.subject?.id
      || value.actor?.fingerprint
      || value.actor?.id
      || value.network?.ipFingerprint
      || value.network?.ip
      || value.token?.fingerprint
      || 'anonymous';
  }

  key(value) {
    return fingerprint(this.principal(value), {
      key: this.fingerprintKey,
      domain: 'rawnode:security:risk-principal:v1',
    });
  }

  addSignal(principal, input = {}) {
    if (!this.enabled) return null;
    const key = this.key(principal);
    const now = nowMs(this.clock);
    this.prune(now);
    let record = this.records.get(key);
    if (!record) {
      if (this.records.size >= this.maxPrincipals) this.evict();
      record = { score: 0, updatedAt: now, expiresAt: now + this.retentionMs, signals: [], lastEffect: 'allow' };
    }

    record.score = decay(record.score, now - record.updatedAt, this.decayHalfLifeMs);
    const weight = Math.max(-100, Math.min(100, Number(input.weight ?? weightForSignal(input)) || 0));
    record.score = Math.max(0, Math.min(100, record.score + weight));
    record.updatedAt = now;
    record.expiresAt = now + this.retentionMs;
    record.signals.push(deepFreeze({
      id: input.id || null,
      type: input.type || input.name || 'signal',
      weight,
      severity: normalizeSeverity(input.severity || 'info'),
      at: new Date(now).toISOString(),
      metadata: redact(input.metadata || input.evidence || {}),
    }));
    if (record.signals.length > this.maxSignalsPerPrincipal) {
      record.signals.splice(0, record.signals.length - this.maxSignalsPerPrincipal);
    }

    const previousEffect = record.lastEffect;
    const result = this._result(key, record, now);
    record.lastEffect = result.effect;
    this.records.delete(key);
    this.records.set(key, record);
    this.stats.signals++;
    this.stats.principals = this.records.size;
    if (result.effect !== previousEffect) {
      if (result.effect === 'quarantine') this.stats.quarantines++;
      else if (result.effect === 'deny') this.stats.denies++;
      else if (result.effect === 'challenge') this.stats.challenges++;
    }
    return result;
  }

  ingest(event) {
    if (!event) return null;
    const principal = this.principal(event);
    const severity = normalizeSeverity(event.severity || 'info');
    const outcome = event.outcome || 'observed';
    let weight = SEVERITY_WEIGHT[severity] || 0;
    if (outcome === 'success') weight = Math.min(0, -Math.max(1, weight / 4));
    if (/rate|failed|denied|revoked|rejected|invalid|replay|tamper/i.test(event.name || '')) weight = Math.max(weight, 8);
    return this.addSignal(principal, {
      id: event.id,
      type: event.name,
      severity,
      weight,
      metadata: { category: event.category, outcome },
    });
  }

  evaluate(principal) {
    const key = this.key(principal);
    return this._result(key, this.records.get(key), nowMs(this.clock));
  }

  _result(key, record, now) {
    const score = record
      ? Math.max(0, Math.min(100, decay(record.score, now - record.updatedAt, this.decayHalfLifeMs)))
      : 0;
    let effect = 'allow';
    if (score >= this.quarantineAt) effect = 'quarantine';
    else if (score >= this.denyAt) effect = 'deny';
    else if (score >= this.challengeAt) effect = 'challenge';
    return deepFreeze({
      principal: key,
      score,
      effect,
      reasons: record?.signals.slice(-10) || [],
      updatedAt: record ? new Date(record.updatedAt).toISOString() : null,
    });
  }

  evaluateContext(context) { return this.evaluate(this.principal(context)); }

  forgive(principal, amount = 100) {
    const key = this.key(principal);
    const record = this.records.get(key);
    if (!record) return false;
    const now = nowMs(this.clock);
    record.score = Math.max(0, decay(record.score, now - record.updatedAt, this.decayHalfLifeMs) - Math.max(0, Number(amount) || 0));
    record.updatedAt = now;
    record.expiresAt = now + this.retentionMs;
    record.lastEffect = this._result(key, record, now).effect;
    return true;
  }

  reset(principal) { return this.records.delete(this.key(principal)); }

  prune(now = nowMs(this.clock)) {
    let count = 0;
    for (const [key, record] of this.records) {
      if (record.expiresAt > now) continue;
      this.records.delete(key);
      count++;
    }
    this.stats.principals = this.records.size;
    return count;
  }

  evict() {
    const key = this.records.keys().next().value;
    if (key === undefined) return false;
    this.records.delete(key);
    this.stats.evicted++;
    return true;
  }

  snapshot() {
    return {
      enabled: this.enabled,
      principals: this.records.size,
      thresholds: {
        challengeAt: this.challengeAt,
        denyAt: this.denyAt,
        quarantineAt: this.quarantineAt,
      },
      stats: { ...this.stats },
    };
  }

  async close() { this.records.clear(); }
}

function decay(score, elapsedMs, halfLifeMs) {
  if (elapsedMs <= 0 || score <= 0) return score;
  return score * (0.5 ** (elapsedMs / halfLifeMs));
}
function weightForSignal(input) {
  const base = SEVERITY_WEIGHT[normalizeSeverity(input.severity || 'info')] || 0;
  return input.outcome === 'success' ? -Math.max(1, base / 4) : base;
}
function bounded(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : fallback;
}

export default SecurityRiskEngine;
