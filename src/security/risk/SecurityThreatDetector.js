'use strict';

import { deepFreeze, fingerprint, normalizeSeverity, nowMs, redact } from '../support/safe.js';

const DEFAULT_RULES = Object.freeze([
  { id: 'credential-stuffing', match: /auth.*(?:failed|rejected)|credential.*failed/i, threshold: 8, severity: 'high', windowMs: 5 * 60_000, incident: true },
  { id: 'revoked-token-reuse', match: /jwt.*revoked|token.*revoked/i, threshold: 3, severity: 'critical', windowMs: 10 * 60_000, incident: true },
  { id: 'cross-protocol-abuse', categories: ['http', 'websocket', 'tcp', 'udp'], threshold: 6, distinctCategories: 3, severity: 'high', windowMs: 10 * 60_000, incident: true },
  { id: 'origin-probing', match: /origin.*rejected|forbidden.*origin/i, threshold: 5, severity: 'high', windowMs: 10 * 60_000, incident: true },
  { id: 'replay-probing', match: /replay|nonce.*reused|duplicate.*signature/i, threshold: 3, severity: 'critical', windowMs: 10 * 60_000, incident: true },
  { id: 'rate-limit-pressure', match: /rate.?limit|admission.*denied/i, threshold: 20, severity: 'medium', windowMs: 5 * 60_000, incident: false },
]);

export class SecurityThreatDetector {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.windowMs = Math.max(1_000, Number(options.windowMs) || 10 * 60_000);
    this.maxSignals = Math.max(1, Number(options.maxSignals) || 100_000);
    this.maxTriggers = Math.max(1, Number(options.maxTriggers) || Math.min(this.maxSignals, 100_000));
    this.autoIncident = options.autoIncident !== false;
    this.incidents = options.incidents || null;
    this.quarantine = options.quarantine || null;
    this.audit = options.audit || null;
    this.clock = options.clock || Date;
    this.fingerprintKey = options.fingerprintKey || null;
    this.rules = [...(options.rules || DEFAULT_RULES)].map(normalizeRule);
    this.signals = new Map();
    this.signalCount = 0;
    this.triggered = new Map();
    this.stats = { ingested: 0, matched: 0, triggered: 0, incidents: 0, evicted: 0, triggerEvictions: 0 };
  }

  principal(event) {
    return event?.subject?.fingerprint
      || event?.subject?.id
      || event?.actor?.fingerprint
      || event?.actor?.id
      || event?.network?.ipFingerprint
      || event?.network?.ip
      || 'anonymous';
  }

  principalKey(event) {
    return fingerprint(this.principal(event), {
      key: this.fingerprintKey,
      domain: 'rawnode:security:threat-principal:v1',
    });
  }

  async ingest(event) {
    if (!this.enabled || !event) return [];
    const now = nowMs(this.clock);
    const principal = this.principalKey(event);
    const row = deepFreeze({
      id: event.id,
      name: event.name,
      category: event.category,
      severity: event.severity,
      outcome: event.outcome,
      at: now,
      evidence: redact(event.evidence || {}),
    });

    const previous = this.signals.get(principal) || [];
    const cutoff = now - Math.max(this.windowMs, ...this.rules.map((rule) => rule.windowMs));
    const list = previous.filter((entry) => entry.at >= cutoff);
    list.push(row);
    this.signalCount += list.length - previous.length;
    this.signals.delete(principal);
    this.signals.set(principal, list);
    this.stats.ingested++;
    this.pruneTriggers(now);
    this.enforceBounds();

    const alerts = [];
    for (const rule of this.rules) {
      const window = list.filter((entry) => entry.at >= now - rule.windowMs && matches(rule, entry));
      if (window.length < rule.threshold) continue;
      if (rule.distinctCategories && new Set(window.map((entry) => entry.category)).size < rule.distinctCategories) continue;

      const triggerKey = `${principal}:${rule.id}`;
      const last = this.triggered.get(triggerKey) || 0;
      if (now - last < rule.cooldownMs) continue;
      this.triggered.delete(triggerKey);
      this.triggered.set(triggerKey, now);
      this.enforceTriggerBounds();
      this.stats.matched += window.length;
      this.stats.triggered++;

      const alert = deepFreeze({
        id: `alert_${fingerprint(`${triggerKey}:${now}`, { key: this.fingerprintKey, domain: 'rawnode:security:threat:v1' }).slice(0, 24)}`,
        rule: rule.id,
        principal,
        severity: rule.severity,
        count: window.length,
        categories: [...new Set(window.map((entry) => entry.category))],
        events: window.slice(-25).map((entry) => entry.id),
        detectedAt: new Date(now).toISOString(),
      });
      alerts.push(alert);

      await this.audit?.record?.({
        name: 'security.threat.detected',
        category: 'threat',
        severity: rule.severity,
        outcome: 'detected',
        subject: event.subject,
        actor: event.actor,
        tenant: event.tenant,
        network: event.network,
        evidence: alert,
      }, { flush: rule.severity === 'critical' });

      if (this.autoIncident && rule.incident && this.incidents) {
        await this.incidents.create({
          title: `Security threat: ${rule.id}`,
          code: `SECURITY_THREAT_${rule.id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
          severity: rule.severity,
          tenantId: event.tenant?.id || null,
          scope: { subject: event.subject, actor: event.actor, network: event.network },
          indicators: [{ rule: rule.id, count: window.length, categories: alert.categories }],
          events: alert.events,
        }, { contain: rule.autoContain === true });
        this.stats.incidents++;
      }
    }
    return alerts;
  }

  register(rule) { this.rules.push(normalizeRule(rule)); return this; }

  enforceBounds() {
    while (this.signalCount > this.maxSignals && this.signals.size) {
      const key = this.signals.keys().next().value;
      const rows = this.signals.get(key) || [];
      this.signals.delete(key);
      this.signalCount = Math.max(0, this.signalCount - rows.length);
      this.stats.evicted++;
    }
  }

  pruneTriggers(now = nowMs(this.clock)) {
    const maximumCooldown = Math.max(this.windowMs, ...this.rules.map((rule) => rule.cooldownMs));
    const cutoff = now - maximumCooldown;
    for (const [key, at] of this.triggered) if (at < cutoff) this.triggered.delete(key);
  }

  enforceTriggerBounds() {
    while (this.triggered.size > this.maxTriggers) {
      this.triggered.delete(this.triggered.keys().next().value);
      this.stats.triggerEvictions++;
    }
  }

  snapshot() {
    return {
      enabled: this.enabled,
      principals: this.signals.size,
      signalCount: this.signalCount,
      triggerCount: this.triggered.size,
      rules: this.rules.map((rule) => ({ ...rule, match: rule.match ? String(rule.match) : null })),
      stats: { ...this.stats },
    };
  }

  async close() {
    this.signals.clear();
    this.triggered.clear();
    this.signalCount = 0;
  }
}

function normalizeRule(value) {
  const source = value.match instanceof RegExp
    ? new RegExp(value.match.source, value.match.flags.replace(/[gy]/g, ''))
    : value.match
      ? new RegExp(String(value.match), 'i')
      : null;
  return Object.freeze({
    id: String(value.id),
    match: source,
    categories: value.categories || null,
    threshold: Math.max(1, Number(value.threshold) || 1),
    distinctCategories: Math.max(0, Number(value.distinctCategories) || 0),
    severity: normalizeSeverity(value.severity || 'high'),
    windowMs: Math.max(1_000, Number(value.windowMs) || 10 * 60_000),
    cooldownMs: Math.max(1_000, Number(value.cooldownMs) || Number(value.windowMs) || 10 * 60_000),
    incident: value.incident !== false,
    autoContain: value.autoContain === true,
  });
}
function matches(rule, entry) {
  if (rule.categories && !rule.categories.includes(entry.category)) return false;
  if (rule.match) {
    rule.match.lastIndex = 0;
    if (!rule.match.test(entry.name || '')) return false;
  }
  return true;
}

export default SecurityThreatDetector;
