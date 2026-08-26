'use strict';

import { deepFreeze, normalizeSeverity, randomId, redact } from '../support/safe.js';
import { SecurityIncidentError } from '../support/errors.js';

const STATES = new Set(['open', 'acknowledged', 'containing', 'contained', 'resolved', 'closed']);

export class SecurityIncident {
  constructor(input = {}) {
    this.id = input.id || randomId('incident');
    this.version = Math.max(1, Number(input.version) || 1);
    this.title = String(input.title || input.code || 'Security incident');
    this.code = String(input.code || 'SECURITY_INCIDENT');
    this.severity = normalizeSeverity(input.severity || 'high');
    this.status = STATES.has(input.status) ? input.status : 'open';
    this.tenantId = input.tenantId || null;
    this.scope = deepFreeze(redact(input.scope || {}));
    this.indicators = deepFreeze(Array.isArray(input.indicators) ? input.indicators.map((entry) => redact(entry)) : []);
    this.events = deepFreeze(Array.isArray(input.events) ? [...input.events] : []);
    this.actions = deepFreeze(Array.isArray(input.actions) ? input.actions.map((entry) => redact(entry)) : []);
    this.notes = deepFreeze(Array.isArray(input.notes) ? input.notes.map((entry) => redact(entry)) : []);
    this.createdAt = input.createdAt || new Date().toISOString();
    this.updatedAt = input.updatedAt || this.createdAt;
    this.acknowledgedAt = input.acknowledgedAt || null;
    this.containedAt = input.containedAt || null;
    this.resolvedAt = input.resolvedAt || null;
    this.expiresAt = input.expiresAt || null;
    Object.freeze(this);
  }

  transition(status, patch = {}) {
    if (!STATES.has(status)) throw new SecurityIncidentError(`Unsupported incident status '${status}'.`, { code: 'SECURITY_INCIDENT_STATUS_INVALID' });
    const allowed = {
      open: new Set(['acknowledged', 'containing', 'contained', 'resolved', 'closed']),
      acknowledged: new Set(['containing', 'contained', 'resolved', 'closed']),
      containing: new Set(['contained', 'resolved', 'closed']),
      contained: new Set(['resolved', 'closed']),
      resolved: new Set(['closed', 'open']),
      closed: new Set(['open']),
    };
    if (status !== this.status && !allowed[this.status]?.has(status)) throw new SecurityIncidentError(`Incident cannot transition from '${this.status}' to '${status}'.`, { code: 'SECURITY_INCIDENT_TRANSITION_INVALID' });
    const now = new Date().toISOString();
    return new SecurityIncident({
      ...this.toJSON(),
      ...patch,
      status,
      version: this.version + 1,
      updatedAt: now,
      acknowledgedAt: status === 'acknowledged' ? now : patch.acknowledgedAt ?? this.acknowledgedAt,
      containedAt: status === 'contained' ? now : patch.containedAt ?? this.containedAt,
      resolvedAt: status === 'resolved' ? now : patch.resolvedAt ?? this.resolvedAt,
    });
  }

  toJSON() { return { ...this }; }
}

export default SecurityIncident;
