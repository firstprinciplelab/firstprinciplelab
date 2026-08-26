'use strict';

import { SecurityPolicyDeniedError } from '../support/errors.js';
import { deepFreeze, redact, safeEqual } from '../support/safe.js';

export class SecurityStudioManager {
  constructor(options = {}) {
    this.security = options.security;
    if (!this.security) throw new TypeError('SecurityStudioManager requires SecurityManager.');
    this.enabled = options.enabled === true;
    this.allowMutations = options.mutations === true;
    this.mutationToken = options.mutationToken || null;
  }

  assertEnabled() { if (!this.enabled) throw new SecurityPolicyDeniedError('Security Studio is disabled.', { code: 'SECURITY_STUDIO_DISABLED', status: 404 }); }
  assertMutation(options = {}) { this.assertEnabled(); if (!this.allowMutations) throw new SecurityPolicyDeniedError('Security Studio mutations are disabled.', { code: 'SECURITY_STUDIO_MUTATIONS_DISABLED' }); if (this.mutationToken && !safeEqual(String(options.token || ''), String(this.mutationToken))) throw new SecurityPolicyDeniedError('Security Studio mutation token is invalid.', { code: 'SECURITY_STUDIO_MUTATION_TOKEN_INVALID', status: 403 }); }

  async snapshot(options = {}) {
    this.assertEnabled();
    const [posture, surface, health, keys, incidents, quarantines] = await Promise.all([
      this.security.posture(options),
      options.surface === false ? null : this.security.surface(options),
      this.security.health(options),
      this.security.keys?.inspect?.({ refresh: options.refresh === true }) || null,
      this.security.incidents?.list?.({ status: options.incidentStatus || ['open', 'acknowledged', 'containing', 'contained'], limit: options.incidentLimit || 100 }) || [],
      this.security.quarantine?.list?.({ limit: options.quarantineLimit || 100 }) || [],
    ]);
    return deepFreeze({
      generatedAt: new Date().toISOString(),
      posture,
      surface,
      health,
      capabilities: this.security.capabilities?.snapshot?.() || null,
      policies: this.security.policies?.snapshot?.() || null,
      admission: this.security.admission?.snapshot?.() || null,
      risk: this.security.risk?.snapshot?.() || null,
      incidents: incidents.map((value) => value?.toJSON?.() || value),
      quarantines: redact(quarantines),
      keys,
      audit: this.security.audit?.snapshot?.() || null,
      metrics: this.security.metrics?.snapshot?.() || null,
      flightRecorder: this.security.recorder?.snapshot?.() || null,
      cluster: this.security.cluster?.snapshot?.() || null,
    });
  }

  async incident(id) { this.assertEnabled(); const value = await this.security.incidents?.get?.(id); return value?.toJSON?.() || value; }
  async acknowledgeIncident(id, options = {}) { this.assertMutation(options); const value = await this.security.incidents.acknowledge(id, options); return value.toJSON(); }
  async containIncident(id, options = {}) { this.assertMutation(options); const value = await this.security.incidents.contain(id, options); return value.toJSON(); }
  async resolveIncident(id, options = {}) { this.assertMutation(options); const value = await this.security.incidents.resolve(id, options); return value.toJSON(); }
  async quarantine(type, value, options = {}) { this.assertMutation(options); return await this.security.quarantine.quarantine(type, value, options); }
  async releaseQuarantine(type, value, options = {}) { this.assertMutation(options); return await this.security.quarantine.release(type, value, options); }
  async rotateKey(id, options = {}) { this.assertMutation(options); return await this.security.keys.rotate(id, options); }
  async attest(options = {}) { this.assertEnabled(); return await this.security.attest(options); }
}
export default SecurityStudioManager;
