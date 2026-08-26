'use strict';

import { SecurityFinding } from '../contracts/SecurityFinding.js';
import { SecurityPostureError } from '../support/errors.js';
import { deepFreeze, mapConcurrent, normalizeSeverity, SEVERITY_WEIGHT } from '../support/safe.js';

export class SecurityPostureEngine {
  constructor(options = {}) {
    this.registry = options.registry;
    if (!this.registry) throw new TypeError('SecurityPostureEngine requires a capability registry.');
    this.configuration = options.configuration;
    this.profile = options.profile || options.configuration?.profile || {};
    this.keys = options.keys || null;
    this.controls = options.controls || null;
    this.metrics = options.metrics || null;
    this.rules = [];
    this.cacheTtlMs = Math.max(0, Number(options.cacheTtlMs ?? options.configuration?.get?.('posture.cacheTtlMs') ?? 30_000) || 0);
    this.timeoutMs = Math.max(1, Number(options.timeoutMs ?? options.configuration?.get?.('posture.timeoutMs') ?? 10_000) || 10_000);
    this.concurrency = Math.max(1, Math.min(256, Number(options.concurrency ?? options.configuration?.get?.('posture.concurrency') ?? 8) || 8));
    this.historyLimit = Math.max(1, Math.min(10_000, Number(options.historyLimit ?? options.configuration?.get?.('posture.historyLimit') ?? 64) || 64));
    this.lastReport = null;
    this.history = [];
  }

  registerRule(rule) {
    if (typeof rule === 'function') rule = { id: rule.name || `rule-${this.rules.length + 1}`, evaluate: rule };
    if (!rule?.id || typeof rule.evaluate !== 'function') throw new TypeError('Security posture rule requires id and evaluate().');
    this.rules.push(Object.freeze({ id: String(rule.id), description: rule.description || null, priority: Number(rule.priority) || 0, evaluate: rule.evaluate }));
    this.rules.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
    return this;
  }

  async inspect(context = {}, options = {}) {
    const now = Date.now();
    if (options.refresh !== true && this.lastReport && now - new Date(this.lastReport.checkedAt).getTime() <= this.cacheTtlMs) return this.lastReport;
    const started = performance.now();
    const capabilityReport = await this.registry.probeAll(context, {
      timeoutMs: options.timeoutMs || this.timeoutMs,
      concurrency: options.concurrency || this.concurrency,
      signal: options.signal,
      diagnostics: options.diagnostics,
    });

    const findings = [];
    findings.push(...this.capabilityFindings(capabilityReport));
    if (this.keys) {
      const keyReport = await this.keys.inspect({ context, refresh: options.refresh, signal: options.signal });
      for (const finding of keyReport.findings || []) findings.push(normalizeFinding(finding, { module: 'security.keys', capability: 'security' }));
    }

    const ruleResults = await mapConcurrent(this.rules, Math.min(this.concurrency, 16), async (rule) => {
      try {
        const value = await rule.evaluate({ context, options, capabilityReport, findings: [...findings], configuration: this.configuration, profile: this.profile });
        return { rule: rule.id, findings: normalizeRuleFindings(value, rule.id), error: null };
      } catch (error) {
        return { rule: rule.id, findings: [normalizeFinding({ code: 'SECURITY_POSTURE_RULE_FAILED', severity: this.profile?.capabilities?.probeFailure || 'high', title: `Posture rule '${rule.id}' failed.`, message: error?.message || String(error), evidence: { rule: rule.id } })], error };
      }
    }, { signal: options.signal, label: 'security posture rules' });
    for (const result of ruleResults) findings.push(...result.findings);

    const deduplicated = dedupeFindings(findings);
    const score = calculateScore(deduplicated);
    const minimumScore = Number(options.minimumScore ?? this.profile?.boot?.minimumScore ?? 0);
    const blocking = deduplicated.filter((finding) => finding.status === 'open' && (finding.severity === 'critical' || (this.profile?.boot?.mode === 'block' && finding.severity === 'high')));
    const ok = score >= minimumScore && blocking.length === 0;
    const report = deepFreeze({
      schemaVersion: 1,
      ok,
      status: !ok ? 'unsafe' : deduplicated.some((finding) => finding.severity === 'medium' || finding.severity === 'warning') ? 'degraded' : 'secure',
      score,
      minimumScore,
      profile: this.profile?.name || this.configuration?.get?.('profile') || null,
      environment: this.configuration?.get?.('environment') || process.env.APP_ENV || process.env.NODE_ENV || 'development',
      checkedAt: new Date().toISOString(),
      durationMs: performance.now() - started,
      summary: summarize(deduplicated),
      findings: deduplicated.map((finding) => finding.toJSON()),
      blocking: blocking.map((finding) => finding.toJSON()),
      capabilities: capabilityReport,
      controls: this.controls?.evidence?.(capabilityReport) || [],
      rules: ruleResults.map((result) => ({ id: result.rule, ok: !result.error, findingCount: result.findings.length })),
    });
    this.lastReport = report;
    this.history.push(report);
    if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    this.metrics?.gauge?.('posture_score', score);
    this.metrics?.gauge?.('posture_findings', deduplicated.length);
    this.metrics?.inc?.('posture_checks_total', { outcome: ok ? 'ok' : 'failed' });
    return report;
  }

  capabilityFindings(report) {
    const findings = [];
    const required = new Set(this.profile?.capabilities?.required || []);
    for (const id of required) {
      const probe = report.byId?.[id];
      if (!probe || probe.available === false) findings.push(normalizeFinding({
        code: 'SECURITY_REQUIRED_CAPABILITY_UNAVAILABLE',
        severity: this.profile?.posture?.missingRequired || 'high',
        title: `Required security capability '${id}' is unavailable.`,
        module: id,
        capability: id,
        remediation: `Register and boot the RawNode ${id} module or remove it from the selected security profile only after an explicit risk decision.`,
        evidence: { required: true, profile: this.profile?.name },
      }));
    }

    for (const probe of report.results || []) {
      if (probe.available !== false && probe.ok === false) findings.push(normalizeFinding({
        code: 'SECURITY_CAPABILITY_UNHEALTHY',
        severity: probe.critical ? (this.profile?.posture?.unhealthyCritical || 'critical') : (this.profile?.capabilities?.probeFailure || 'high'),
        title: `Security capability '${probe.id}' is unhealthy.`,
        module: probe.module,
        capability: probe.id,
        evidence: { state: probe.state, error: probe.error, ready: probe.ready, live: probe.live },
      }));
      for (const finding of probe.findings || []) findings.push(normalizeFinding(finding, { module: probe.module, capability: probe.id }));
    }
    return findings;
  }

  assert(report = this.lastReport) {
    if (!report) throw new SecurityPostureError('Security posture has not been evaluated.', { code: 'SECURITY_POSTURE_NOT_EVALUATED' });
    if (!report.ok) throw new SecurityPostureError(`Security posture failed with score ${report.score}/${report.minimumScore}.`, { code: 'SECURITY_POSTURE_BLOCKED', details: { score: report.score, minimumScore: report.minimumScore, blocking: report.blocking } });
    return report;
  }

  snapshot() { return deepFreeze({ lastReport: this.lastReport, history: [...this.history], rules: this.rules.map((rule) => ({ id: rule.id, description: rule.description, priority: rule.priority })) }); }
}

function normalizeRuleFindings(value, rule) {
  if (value == null || value === true) return [];
  if (value === false) return [normalizeFinding({ code: 'SECURITY_POSTURE_RULE_FAILED', severity: 'high', title: `Posture rule '${rule}' failed.` })];
  const rows = Array.isArray(value) ? value : Array.isArray(value.findings) ? value.findings : [value];
  return rows.map((finding) => normalizeFinding(finding, { control: rule }));
}
function normalizeFinding(value, defaults = {}) { return value instanceof SecurityFinding ? value : new SecurityFinding({ ...defaults, ...(value || {}) }); }
function dedupeFindings(values) {
  const byFingerprint = new Map();
  for (const value of values) {
    const finding = normalizeFinding(value);
    const current = byFingerprint.get(finding.fingerprint);
    if (!current || (SEVERITY_WEIGHT[finding.severity] || 0) > (SEVERITY_WEIGHT[current.severity] || 0)) byFingerprint.set(finding.fingerprint, finding);
  }
  return [...byFingerprint.values()].sort((a, b) => (SEVERITY_WEIGHT[b.severity] || 0) - (SEVERITY_WEIGHT[a.severity] || 0) || a.code.localeCompare(b.code));
}
function calculateScore(findings) { const penalty = findings.filter((finding) => finding.status === 'open').reduce((sum, finding) => sum + Math.max(0, Number(finding.weight) || SEVERITY_WEIGHT[normalizeSeverity(finding.severity)] || 0), 0); return Math.max(0, Math.min(100, 100 - penalty)); }
function summarize(findings) { const counts = { critical: 0, high: 0, medium: 0, warning: 0, low: 0, info: 0, total: findings.length }; for (const finding of findings) counts[normalizeSeverity(finding.severity)]++; return counts; }

export default SecurityPostureEngine;
