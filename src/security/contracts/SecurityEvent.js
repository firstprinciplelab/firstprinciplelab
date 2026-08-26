'use strict';

import { deepFreeze, normalizeSeverity, randomId, redact, sanitizeIdentifier } from '../support/safe.js';

export class SecurityEvent {
  constructor(input = {}) {
    this.schemaVersion = 1;
    this.id = input.id || randomId('event');
    this.name = sanitizeIdentifier(input.name || input.event || 'security.event', 'security.event', 256);
    this.category = sanitizeIdentifier(input.category || categoryFromName(this.name), 'security', 128);
    this.action = sanitizeIdentifier(input.action || this.name, this.name, 256);
    this.outcome = sanitizeIdentifier(input.outcome || 'observed', 'observed', 64);
    this.severity = normalizeSeverity(input.severity || 'info');
    this.source = deepFreeze(redact(normalizeSource(input.source, input.module)));
    this.application = deepFreeze(redact(input.application || {}));
    this.tenant = deepFreeze(redact(input.tenant || null));
    this.actor = deepFreeze(redact(input.actor || null));
    this.subject = deepFreeze(redact(input.subject || null));
    this.resource = deepFreeze(redact(input.resource || null));
    this.network = deepFreeze(redact(input.network || null));
    this.trace = deepFreeze(redact(input.trace || {}));
    this.policy = deepFreeze(redact(input.policy || null));
    this.incident = deepFreeze(redact(input.incident || null));
    this.evidence = deepFreeze(redact(input.evidence || input.payload || {}));
    this.occurredAt = input.occurredAt || new Date().toISOString();
    this.receivedAt = input.receivedAt || new Date().toISOString();
    this.previousHash = input.previousHash || null;
    this.hash = input.hash || null;
    Object.freeze(this);
  }

  withChain(chain = {}) {
    return new SecurityEvent({ ...this.toJSON(), previousHash: chain.previousHash || null, hash: chain.hash || null });
  }

  toJSON() { return { ...this }; }
}

function categoryFromName(name) { return String(name).split(/[.:]/)[0] || 'security'; }
function normalizeSource(source, module) {
  if (typeof source === 'string') return { module: source };
  return { module: module || source?.module || 'security', service: source?.service || null, node: source?.node || process.pid };
}

export default SecurityEvent;
