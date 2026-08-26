'use strict';

import { deepFreeze, randomId, redact, sanitizeIdentifier } from '../support/safe.js';

export class SecurityContext {
  constructor(input = {}) {
    this.id = input.id || randomId('ctx');
    this.kind = sanitizeIdentifier(input.kind || inferKind(input), 'operation', 64);
    this.protocol = sanitizeIdentifier(input.protocol || input.transport?.protocol || 'internal', 'internal', 32);
    this.operation = sanitizeIdentifier(input.operation || input.action || input.route?.name || input.route?.path || 'unknown', 'unknown', 512);
    this.environment = sanitizeIdentifier(input.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development', 'development', 64);
    this.application = sanitizeIdentifier(input.application || process.env.APP_NAME || 'RawNode', 'RawNode', 128);
    this.tenant = freezeIdentity(input.tenant || (input.tenantId ? { id: input.tenantId } : null));
    this.actor = freezeIdentity(input.actor || input.user || null);
    this.subject = freezeIdentity(input.subject || input.actor || input.user || null);
    this.session = freezeIdentity(input.session || null);
    this.token = freezeIdentity(input.token || null);
    this.device = freezeIdentity(input.device || null);
    this.network = deepFreeze(redact(input.network || {}));
    this.transport = deepFreeze(redact(input.transport || {}));
    this.assurance = deepFreeze(normalizeAssurance(input.assurance || {}));
    this.request = deepFreeze(redact(input.request || {}));
    this.resource = deepFreeze(redact(input.resource || {}));
    this.attributes = deepFreeze(redact(input.attributes || {}));
    this.trace = deepFreeze(redact({
      requestId: input.requestId || input.trace?.requestId || null,
      correlationId: input.correlationId || input.trace?.correlationId || null,
      traceId: input.traceId || input.trace?.traceId || null,
      spanId: input.spanId || input.trace?.spanId || null,
    }));
    this.risk = deepFreeze(redact(input.risk || {}));
    this.incident = deepFreeze(redact(input.incident || {}));
    this.createdAt = input.createdAt || new Date().toISOString();
    Object.freeze(this);
  }

  with(overrides = {}) {
    return new SecurityContext({ ...this.toJSON(), ...overrides, id: overrides.id || this.id });
  }

  principalKey() {
    return this.subject?.fingerprint || this.subject?.id || this.actor?.fingerprint || this.actor?.id || this.network?.ipFingerprint || this.network?.ip || 'anonymous';
  }

  toJSON() {
    return {
      id: this.id,
      kind: this.kind,
      protocol: this.protocol,
      operation: this.operation,
      environment: this.environment,
      application: this.application,
      tenant: this.tenant,
      actor: this.actor,
      subject: this.subject,
      session: this.session,
      token: this.token,
      device: this.device,
      network: this.network,
      transport: this.transport,
      assurance: this.assurance,
      request: this.request,
      resource: this.resource,
      attributes: this.attributes,
      trace: this.trace,
      risk: this.risk,
      incident: this.incident,
      createdAt: this.createdAt,
    };
  }
}

function freezeIdentity(value) {
  if (!value) return null;
  if (typeof value !== 'object') return Object.freeze({ id: String(value) });
  const output = {};
  for (const key of ['id', 'type', 'name', 'fingerprint', 'tenantId', 'userId', 'kid', 'jti', 'issuer', 'audience', 'scope']) {
    if (value[key] !== undefined && value[key] !== null) output[key] = redact(value[key]);
  }
  return Object.freeze(output);
}

function normalizeAssurance(value) {
  return {
    authenticated: value.authenticated === true,
    mfa: value.mfa === true,
    recentAuthentication: value.recentAuthentication === true,
    authenticationAgeMs: Number.isFinite(Number(value.authenticationAgeMs)) ? Number(value.authenticationAgeMs) : null,
    senderConstrained: value.senderConstrained === true,
    secureTransport: value.secureTransport === true,
    trustedDevice: value.trustedDevice === true,
    level: value.level || null,
    methods: Array.isArray(value.methods) ? [...value.methods] : [],
  };
}

function inferKind(input) {
  if (input.request || input.req) return 'http';
  if (input.connection || input.socket) return 'connection';
  if (input.job) return 'job';
  if (input.event) return 'event';
  return 'operation';
}

export default SecurityContext;
