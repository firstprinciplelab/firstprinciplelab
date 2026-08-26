'use strict';

import { KeyReference } from '../contracts/KeyReference.js';
import { SecurityFinding } from '../contracts/SecurityFinding.js';
import { SecurityConfigurationError } from '../support/errors.js';
import { deepFreeze, fingerprint, redact } from '../support/safe.js';

export class SecurityKeyCoordinator {
  constructor(options = {}) {
    this.capabilities = options.capabilities || null;
    this.minimumBytes = Math.max(1, Number(options.minimumBytes) || 32);
    this.requireRotationMetadata = options.requireRotationMetadata === true;
    this.duplicatePurposePolicy = options.duplicatePurposePolicy || 'warning';
    this.warnBeforeExpiryMs = Math.max(0, Number(options.warnBeforeExpiryMs) || 14 * 24 * 60 * 60_000);
    this.maxReferences = Math.max(1, Number(options.maxReferences) || 10_000);
    this.fingerprintKey = options.fingerprintKey || null;
    this.references = new Map();
    this.rotators = new Map();
    this.lastReport = null;
    this.stats = { registered: 0, discovered: 0, rotations: 0, failures: 0 };
    for (const reference of options.references || []) this.register(reference);
  }

  register(input, options = {}) {
    const reference = input instanceof KeyReference ? input : new KeyReference(input, { fingerprintKey: this.fingerprintKey });
    if (!this.references.has(reference.id) && this.references.size >= this.maxReferences) throw new SecurityConfigurationError(`Security key inventory exceeds ${this.maxReferences} references.`, { code: 'SECURITY_KEY_REFERENCE_LIMIT' });
    if (this.references.has(reference.id) && options.replace !== true) return this.references.get(reference.id);
    this.references.set(reference.id, reference);
    if (typeof options.rotate === 'function' || typeof input.rotate === 'function') this.rotators.set(reference.id, options.rotate || input.rotate);
    this.stats.registered++;
    return reference;
  }

  async discover(options = {}) {
    if (!this.capabilities) return [];
    const values = await this.capabilities.keyReferences({}, options);
    const output = [];
    for (const value of values) {
      try { output.push(this.register(value, { replace: options.replace === true, rotate: value.rotate })); }
      catch (error) { if (options.failFast) throw error; this.stats.failures++; }
    }
    this.stats.discovered += output.length;
    return output;
  }

  get(id) { return this.references.get(String(id)) || null; }
  list() { return [...this.references.values()].map(publicReference); }

  async inspect(options = {}) {
    if (options.refresh !== false) await this.discover(options);
    const now = Number(options.now) || Date.now();
    const findings = [];
    const byFingerprint = new Map();
    for (const reference of this.references.values()) {
      if (reference.active && Number.isFinite(reference.bytes) && reference.bytes < this.minimumBytes) findings.push(new SecurityFinding({ code: 'SECURITY_KEY_TOO_SHORT', severity: 'critical', title: `Key '${reference.id}' is below the ${this.minimumBytes}-byte minimum.`, module: reference.module, capability: reference.module, evidence: { id: reference.id, purpose: reference.purpose, bytes: reference.bytes, minimumBytes: this.minimumBytes }, remediation: 'Rotate the key to an independently generated key that satisfies the active security profile.' }));
      if (reference.active && this.requireRotationMetadata && !reference.createdAt && !reference.rotatedAt) findings.push(new SecurityFinding({ code: 'SECURITY_KEY_ROTATION_METADATA_MISSING', severity: 'high', title: `Key '${reference.id}' has no creation or rotation metadata.`, module: reference.module, evidence: { id: reference.id, purpose: reference.purpose }, remediation: 'Record createdAt/rotatedAt and manage the key through the Security key inventory.' }));
      if (reference.expiresAt) {
        const expiresAt = new Date(reference.expiresAt).getTime();
        if (expiresAt <= now) findings.push(new SecurityFinding({ code: 'SECURITY_KEY_EXPIRED', severity: 'critical', title: `Key '${reference.id}' is expired.`, module: reference.module, evidence: { id: reference.id, purpose: reference.purpose, expiresAt: reference.expiresAt }, remediation: 'Rotate the expired key and retain only the minimum verification grace window.' }));
        else if (expiresAt - now <= this.warnBeforeExpiryMs) findings.push(new SecurityFinding({ code: 'SECURITY_KEY_EXPIRING', severity: 'high', title: `Key '${reference.id}' is approaching expiration.`, module: reference.module, evidence: { id: reference.id, purpose: reference.purpose, expiresAt: reference.expiresAt, remainingMs: expiresAt - now }, remediation: 'Schedule key rotation before expiration and verify multi-node rollout.' }));
      }
      if (reference.fingerprint) {
        const list = byFingerprint.get(reference.fingerprint) || [];
        list.push(reference); byFingerprint.set(reference.fingerprint, list);
      }
    }
    for (const references of byFingerprint.values()) {
      const purposes = new Set(references.map((entry) => `${entry.module}:${entry.purpose}`));
      if (purposes.size <= 1) continue;
      findings.push(new SecurityFinding({ code: 'SECURITY_KEY_REUSED_ACROSS_PURPOSES', severity: this.duplicatePurposePolicy, title: 'A cryptographic key is reused across independent security domains.', module: 'security.keys', evidence: { references: references.map((entry) => ({ id: entry.id, module: entry.module, purpose: entry.purpose })), fingerprint: references[0].fingerprint.slice(0, 16) }, remediation: 'Generate independent keys for JWT signing, sessions, audit integrity, cluster control, configuration patches, and transport encryption.' }));
    }
    const report = deepFreeze({ ok: !findings.some((entry) => entry.severity === 'critical'), checkedAt: new Date(now).toISOString(), summary: { references: this.references.size, active: [...this.references.values()].filter((entry) => entry.active).length, primary: [...this.references.values()].filter((entry) => entry.primary).length, findings: findings.length }, references: this.list(), findings: findings.map((entry) => entry.toJSON()), stats: { ...this.stats } });
    this.lastReport = report;
    return report;
  }

  async rotate(id, options = {}) {
    const reference = this.get(id);
    if (!reference) throw new SecurityConfigurationError(`Security key '${id}' is not registered.`, { code: 'SECURITY_KEY_NOT_FOUND' });
    const rotator = this.rotators.get(reference.id);
    if (!rotator) throw new SecurityConfigurationError(`Security key '${id}' does not expose a rotation handler.`, { code: 'SECURITY_KEY_ROTATION_UNSUPPORTED' });
    try {
      const result = await rotator(reference, options);
      this.stats.rotations++;
      if (result?.reference) this.register(result.reference, { replace: true, rotate: result.rotate || rotator });
      return redact(result);
    } catch (error) { this.stats.failures++; throw error; }
  }

  fingerprintSecret(value, purpose = 'unknown') { return fingerprint(value, { key: this.fingerprintKey, domain: `rawnode:security:key:${purpose}` }); }
  snapshot() { return deepFreeze({ references: this.list(), lastReport: this.lastReport, stats: { ...this.stats } }); }
  async close() { this.references.clear(); this.rotators.clear(); }
}

function publicReference(reference) { return { id: reference.id, module: reference.module, purpose: reference.purpose, algorithm: reference.algorithm, primary: reference.primary, active: reference.active, createdAt: reference.createdAt, notBefore: reference.notBefore, expiresAt: reference.expiresAt, rotatedAt: reference.rotatedAt, bytes: reference.bytes, fingerprint: reference.fingerprint ? reference.fingerprint.slice(0, 16) : null, metadata: redact(reference.metadata) }; }
export default SecurityKeyCoordinator;
