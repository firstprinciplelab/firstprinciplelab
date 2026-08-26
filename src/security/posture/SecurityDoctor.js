'use strict';

import { deepFreeze, redact } from '../support/safe.js';

export class SecurityDoctor {
  constructor(options = {}) {
    this.posture = options.posture;
    this.surface = options.surface || null;
    this.keys = options.keys || null;
    this.health = options.health || null;
    this.configuration = options.configuration || null;
    this.manager = options.manager || null;
  }

  async inspect(options = {}) {
    const [posture, surface, keys, health] = await Promise.all([
      this.posture?.inspect?.({}, { ...options, refresh: options.refresh !== false }) || null,
      options.surface === false ? null : this.surface?.scan?.(options) || null,
      options.keys === false ? null : this.keys?.inspect?.({ refresh: options.refresh !== false }) || null,
      this.health?.check?.({ refresh: options.refresh !== false }) || null,
    ]);
    const recommendations = buildRecommendations(posture, surface, keys);
    return deepFreeze({
      ok: (posture?.ok !== false) && (health?.ok !== false),
      checkedAt: new Date().toISOString(),
      profile: posture?.profile || this.configuration?.get?.('profile') || null,
      environment: posture?.environment || this.configuration?.get?.('environment') || null,
      score: posture?.score ?? null,
      summary: posture?.summary || null,
      posture,
      surface,
      keys,
      health,
      recommendations,
      configuration: this.configuration?.toJSON?.() || null,
      runtime: this.manager?.snapshot?.({ compact: true }) || null,
    });
  }
}

function buildRecommendations(posture, surface, keys) {
  const output = [];
  const seen = new Set();
  for (const finding of posture?.findings || []) {
    const message = finding.remediation || finding.message;
    if (!message || seen.has(message)) continue;
    seen.add(message); output.push({ severity: finding.severity, code: finding.code, message });
  }
  for (const issue of surface?.issues || []) {
    const message = issue.remediation || issue.message;
    if (!message || seen.has(message)) continue;
    seen.add(message); output.push({ severity: issue.severity || 'medium', code: issue.code, message });
  }
  for (const finding of keys?.findings || []) {
    const message = finding.remediation || finding.message || finding.title;
    if (!message || seen.has(message)) continue;
    seen.add(message); output.push({ severity: finding.severity || 'medium', code: finding.code, message });
  }
  return redact(output);
}

export default SecurityDoctor;
