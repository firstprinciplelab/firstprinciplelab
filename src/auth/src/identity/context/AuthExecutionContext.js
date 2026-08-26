'use strict';

import { boundedInteger, deepFreeze, randomId, remainingMs, throwIfAborted } from '../support.js';

export class AuthExecutionContext {
  constructor(input = {}, options = {}) {
    this.id = String(options.id || input.id || input.contextId || randomId('auth-context'));
    this.protocol = String(options.protocol || input.protocol || inferProtocol(input));
    this.request = input.request || input.req || null;
    this.response = input.response || input.res || null;
    this.session = input.session || this.request?.session || null;
    this.connection = input.connection || input.socket || null;
    this.message = input.message || input.packet || input.frame || null;
    this.signal = options.signal || input.signal || this.request?.signal || null;
    this.startedAt = Number(options.startedAt || Date.now());
    const timeoutMs = boundedInteger(options.timeoutMs ?? input.timeoutMs, 0, 0, 86_400_000);
    this.deadlineAt = options.deadlineAt || input.deadlineAt || (timeoutMs ? Date.now() + timeoutMs : null);
    this.requestId = String(options.requestId || input.requestId || this.request?.id || this.request?.requestId || this.id);
    this.correlationId = options.correlationId || input.correlationId || this.request?.correlationId || null;
    this.tenantId = normalize(input.tenantId ?? input.tenant_id ?? this.request?.tenantId ?? this.request?.tenant_id ?? this.request?.tenant?.id);
    this.teamId = normalize(input.teamId ?? input.team_id ?? this.request?.teamId ?? this.request?.team_id ?? this.request?.team?.id);
    this.guard = options.guard || input.guard || input.guardName || null;
    this.attributes = Object.create(null);
    Object.assign(this.attributes, input.attributes || {}, options.attributes || {});
  }

  static from(input = {}, options = {}) {
    if (input instanceof AuthExecutionContext) return input;
    if (input?.authExecutionContext instanceof AuthExecutionContext) return input.authExecutionContext;
    return new AuthExecutionContext(input, options);
  }

  remainingMs() { return remainingMs(this.deadlineAt); }
  throwIfAborted() {
    throwIfAborted(this.signal);
    if (this.deadlineAt && this.remainingMs() <= 0) {
      throw Object.assign(new Error('Authentication operation deadline exceeded.'), {
        name: 'AuthDeadlineExceededError', code: 'AUTH_DEADLINE_EXCEEDED', status: 503,
      });
    }
  }
  set(key, value) { this.attributes[String(key)] = value; return this; }
  get(key, fallback = undefined) { return Object.prototype.hasOwnProperty.call(this.attributes, key) ? this.attributes[key] : fallback; }
  snapshot() {
    return deepFreeze({
      id: this.id,
      protocol: this.protocol,
      requestId: this.requestId,
      correlationId: this.correlationId,
      tenantId: this.tenantId,
      teamId: this.teamId,
      guard: this.guard,
      startedAt: this.startedAt,
      deadlineAt: this.deadlineAt,
      remainingMs: this.remainingMs(),
      aborted: this.signal?.aborted === true,
      attributes: { ...this.attributes },
    });
  }
}

function inferProtocol(input) {
  if (input.protocol) return input.protocol;
  if (input.message || input.frame) return 'websocket';
  if (input.packet || input.rinfo) return 'udp';
  if (input.connection || input.socket) return 'tcp';
  if (input.job) return 'job';
  if (input.command) return 'console';
  return 'http';
}
function normalize(value) { return value == null || value === '' ? null : String(value); }

export default AuthExecutionContext;
