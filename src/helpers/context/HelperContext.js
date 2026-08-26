'use strict';
import { deepFreeze, safeBound, safeResolve } from '../support/safe.js';
import { HelperContextUnavailableError, HelperOperationAbortedError } from '../errors/HelperError.js';
export class HelperContext {
  constructor(values = {}) {
    this.app = values.app || values.application || null;
    this.application = this.app;
    this.container = values.container || this.app?.container || this.app || null;
    this.kind = String(values.kind || values.runtime || values.protocol || values.scope || 'application');
    this.protocol = values.protocol || inferProtocol(values);
    this.scope = values.scope || null;
    this.scopeId = values.scopeId || null;
    this.request = values.request || null;
    this.response = values.response || null;
    this.connection = values.connection || null;
    this.message = values.message || null;
    this.job = values.job || null;
    this.command = values.command || null;
    this.principal = values.principal ?? values.user ?? null;
    this.user = values.user ?? this.principal ?? null;
    this.tenantId = values.tenantId ?? values.tenant ?? null;
    this.tenant = values.tenant ?? this.tenantId ?? null;
    this.teamId = values.teamId ?? values.team ?? null;
    this.locale = values.locale || null;
    this.timezone = values.timezone || null;
    this.requestId = values.requestId || values.correlationId || null;
    this.correlationId = values.correlationId || this.requestId || null;
    this.traceId = values.traceId || null;
    this.signal = values.signal || null;
    this.deadlineAt = Number.isFinite(Number(values.deadlineAt)) ? Number(values.deadlineAt) : null;
    this.logger = values.logger || safeResolve(this.app, 'logger', null);
    this.security = values.security || this.request?.security || null;
    this.auth = values.auth || this.request?.auth || null;
    this.metadata = deepFreeze({ ...(values.metadata || {}) });
    Object.freeze(this);
  }
  service(key, fallback = null) { return safeResolve(this.app, key, fallback); }
  requireService(key) { const value = this.service(key, null); if (value == null) throw new HelperContextUnavailableError(String(key), { code: 'HELPER_SERVICE_UNAVAILABLE', details: { service: String(key) } }); return value; }
  hasService(key) { return safeBound(this.app, key); }
  remainingMs(now = Date.now()) { return this.deadlineAt == null ? Infinity : Math.max(0, this.deadlineAt - now); }
  throwIfAborted() {
    if (!this.signal?.aborted) return this;
    if (this.signal.reason instanceof Error) throw this.signal.reason;
    throw new HelperOperationAbortedError('RawNode Helper context was aborted.', { details: { reason: this.signal.reason ?? null } });
  }
  toJSON() { return Object.freeze({ kind: this.kind, protocol: this.protocol, scope: this.scope, scopeId: this.scopeId, command: this.command, principalId: identityOf(this.principal), tenantId: this.tenantId, teamId: this.teamId, locale: this.locale, timezone: this.timezone, requestId: this.requestId, correlationId: this.correlationId, traceId: this.traceId, deadlineAt: this.deadlineAt, aborted: this.signal?.aborted === true, metadata: this.metadata }); }
}
function identityOf(value) { return value?.id ?? value?._id ?? value?.sub ?? value?.subjectId ?? null; }
function inferProtocol(values) { if (values.request || values.response) return 'http'; if (values.connection && values.message) return values.connection?.protocol || 'message'; if (values.connection) return values.connection?.protocol || 'connection'; if (values.job) return 'job'; if (values.command) return 'console'; return null; }
export default HelperContext;
