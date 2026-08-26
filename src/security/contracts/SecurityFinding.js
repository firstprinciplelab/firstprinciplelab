'use strict';

import { deepFreeze, fingerprint, normalizeSeverity, randomId, redact, SEVERITY_WEIGHT } from '../support/safe.js';

export class SecurityFinding {
  constructor(input = {}) {
    this.id = input.id || randomId('finding');
    this.code = String(input.code || 'SECURITY_FINDING');
    this.severity = normalizeSeverity(input.severity || 'info');
    this.weight = Number.isFinite(Number(input.weight)) ? Number(input.weight) : SEVERITY_WEIGHT[this.severity] || 0;
    this.status = String(input.status || 'open');
    this.title = String(input.title || input.message || this.code);
    this.message = String(input.message || this.title);
    this.module = input.module || input.capability || null;
    this.capability = input.capability || input.module || null;
    this.control = input.control || null;
    this.tenantId = input.tenantId || null;
    this.remediation = input.remediation || null;
    this.evidence = deepFreeze(redact(input.evidence || {}));
    this.references = deepFreeze(Array.isArray(input.references) ? [...input.references] : []);
    this.observedAt = input.observedAt || new Date().toISOString();
    this.fingerprint = input.fingerprint || fingerprint({ code: this.code, module: this.module, tenantId: this.tenantId, evidence: this.evidence }, { domain: 'rawnode:security:finding:v1' });
    Object.freeze(this);
  }

  toJSON() { return { ...this }; }
}

export default SecurityFinding;
