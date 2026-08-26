'use strict';

import { HelperContext } from './HelperContext.js';
import { safeBound, safeResolve } from '../support/safe.js';

export const FOUNDATION_INVOCATION_STORAGE = Symbol.for('rawnode.foundation.invocation.storage');
export const HELPER_CONTEXT_SYMBOL = Symbol.for('rawnode.helpers.context');

function first(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null) return value;
  }
  return null;
}
function scopeValue(store, ...keys) {
  if (!store?.get) return null;
  for (const key of keys) if (store.has(key)) return store.get(key);
  return null;
}
function scopeMeta(store) {
  return store?.[Symbol.for('rawnode.container.scope-meta')] || null;
}
function currentInvocation() {
  try { return globalThis[FOUNDATION_INVOCATION_STORAGE]?.getStore?.() || null; }
  catch { return null; }
}
function identityOf(value) {
  if (value == null) return null;
  if (typeof value !== 'object') return value;
  return value.id ?? value._id ?? value.tenantId ?? value.teamId ?? value.sub ?? null;
}
function assertSynchronousResolver(value, name) {
  if (value && typeof value.then === 'function') {
    throw new TypeError(`RawNode Helper ${name} must be synchronous.`);
  }
  return value;
}

export class HelperContextAdapter {
  constructor(options = {}) {
    this.app = options.app || null;
    this.container = options.container || this.app?.container || this.app || null;
    this.invocationResolver = options.invocationResolver || currentInvocation;
    this.principalResolver = options.principalResolver || null;
    this.tenantResolver = options.tenantResolver || null;
    this.allowUnownedInvocation = options.allowUnownedInvocation === true;
  }

  invocation() {
    try { return this.invocationResolver?.(this.app) || null; }
    catch { return null; }
  }

  current(explicit = null) {
    if (explicit instanceof HelperContext) return explicit;
    const supplied = explicit && typeof explicit === 'object' ? explicit : {};
    const observedInvocation = this.invocation() || {};
    const invocation = this._belongsToApplication(observedInvocation)
      ? observedInvocation
      : {};

    const requestScope = this._scope('request');
    const connectionScope = this._scope('connection');
    const messageScope = this._scope('message');
    const jobScope = this._scope('job');
    const tenantScope = this._scope('tenant');
    const active = requestScope
      || messageScope
      || connectionScope
      || jobScope
      || tenantScope
      || this._scope();

    const request = first(
      supplied.request,
      invocation.request,
      scopeValue(requestScope, 'request', 'request.raw'),
    );
    const response = first(
      supplied.response,
      invocation.response,
      scopeValue(requestScope, 'response', 'response.raw'),
    );
    const connection = first(
      supplied.connection,
      invocation.connection,
      scopeValue(messageScope, 'connection'),
      scopeValue(connectionScope, 'connection'),
    );
    const message = first(
      supplied.message,
      invocation.message,
      scopeValue(messageScope, 'message'),
    );
    const job = first(
      supplied.job,
      invocation.job,
      scopeValue(jobScope, 'job'),
    );

    const principalCandidate = first(
      supplied.principal,
      supplied.user,
      invocation.principal,
      invocation.user,
      scopeValue(requestScope, 'principal', 'user', 'auth.user'),
      scopeValue(connectionScope, 'principal', 'user'),
      request?.auth?.principal,
      request?.auth?.user,
      request?.principal,
      request?.user,
      connection?.auth?.principal,
      connection?.auth?.user,
      connection?.principal,
      connection?.user,
    );
    const principalResolution = typeof this.principalResolver === 'function'
      ? assertSynchronousResolver(this.principalResolver({
        app: this.app,
        invocation,
        request,
        response,
        connection,
        message,
        job,
        principal: principalCandidate,
      }), 'principalResolver')
      : undefined;
    const resolvedPrincipal = principalResolution === undefined
      ? principalCandidate
      : principalResolution?.principal ?? principalResolution?.user ?? principalResolution;

    const tenantValue = first(
      supplied.tenant,
      invocation.tenant,
      scopeValue(tenantScope, 'tenant'),
      scopeValue(requestScope, 'tenant'),
      request?.tenant,
      connection?.tenant,
    );
    const tenantIdCandidate = first(
      supplied.tenantId,
      invocation.tenantId,
      scopeValue(tenantScope, 'tenant.id', 'tenantId'),
      scopeValue(requestScope, 'tenant.id', 'tenantId'),
      request?.tenantId,
      connection?.tenantId,
      identityOf(tenantValue),
    );
    const tenantResolution = typeof this.tenantResolver === 'function'
      ? assertSynchronousResolver(this.tenantResolver({
        app: this.app,
        invocation,
        request,
        connection,
        tenant: tenantValue,
        tenantId: tenantIdCandidate,
      }), 'tenantResolver')
      : undefined;
    const resolvedTenant = tenantResolution === undefined
      ? first(tenantValue, tenantIdCandidate)
      : tenantResolution?.tenant ?? tenantResolution;
    const resolvedTenantId = tenantResolution === undefined
      ? first(tenantIdCandidate, identityOf(resolvedTenant))
      : first(tenantResolution?.tenantId, identityOf(resolvedTenant));

    const teamValue = first(
      supplied.team,
      invocation.team,
      request?.team,
      connection?.team,
    );
    const teamId = first(
      supplied.teamId,
      invocation.teamId,
      request?.teamId,
      connection?.teamId,
      identityOf(teamValue),
    );

    return new HelperContext({
      ...invocation,
      ...supplied,
      app: supplied.app || supplied.application || invocation.app || invocation.application || this.app,
      container: supplied.container || invocation.container || this.container,
      request,
      response,
      connection,
      message,
      job,
      principal: resolvedPrincipal,
      user: resolvedPrincipal,
      tenantId: resolvedTenantId,
      tenant: resolvedTenant,
      teamId,
      scope: supplied.scope || scopeMeta(active)?.name || invocation.scope || null,
      scopeId: supplied.scopeId || scopeMeta(active)?.id || invocation.scopeId || null,
      protocol: supplied.protocol
        || invocation.protocol
        || inferProtocol({ request, response, connection, message, job, invocation }),
      kind: supplied.kind
        || invocation.kind
        || invocation.runtime
        || scopeMeta(active)?.name
        || inferProtocol({ request, response, connection, message, job, invocation })
        || 'application',
      requestId: first(
        supplied.requestId,
        invocation.requestId,
        request?.id,
        request?.requestId,
        scopeValue(requestScope, 'request.id'),
      ),
      correlationId: first(
        supplied.correlationId,
        invocation.correlationId,
        request?.correlationId,
        message?.correlationId,
        job?.correlationId,
      ),
      traceId: first(
        supplied.traceId,
        invocation.traceId,
        request?.traceId,
        request?.context?.traceId,
        message?.traceId,
        job?.traceId,
      ),
      signal: first(
        supplied.signal,
        invocation.signal,
        request?.signal,
        request?.context?.signal,
        connection?.signal,
        message?.signal,
        job?.signal,
      ),
      deadlineAt: first(
        supplied.deadlineAt,
        invocation.deadlineAt,
        request?.deadlineAt,
        request?.context?.deadlineAt,
        message?.deadlineAt,
        job?.deadlineAt,
      ),
      locale: first(supplied.locale, invocation.locale, request?.locale, connection?.locale),
      timezone: first(
        supplied.timezone,
        invocation.timezone,
        request?.timezone,
        connection?.timezone,
      ),
      auth: first(supplied.auth, invocation.auth, request?.auth, connection?.auth),
      security: first(
        supplied.security,
        invocation.security,
        request?.security,
        connection?.security,
      ),
      metadata: {
        ...(invocation.metadata || {}),
        ...(scopeMeta(active)?.metadata || {}),
        ...(supplied.metadata || {}),
      },
    });
  }

  isActive() {
    const invocation = this.invocation();
    if (invocation && this._belongsToApplication(invocation)) return true;
    return !!this._scope();
  }

  hasCapability(key) { return safeBound(this.app, key); }
  resolveService(key, fallback = null) { return safeResolve(this.app, key, fallback); }

  _belongsToApplication(invocation) {
    if (!invocation || typeof invocation !== 'object') return false;
    if (!this.app) return true;
    const owner = invocation.app || invocation.application || null;
    return owner == null ? this.allowUnownedInvocation : owner === this.app;
  }

  _scope(name = null) {
    try { return this.container?.currentScope?.(name) || null; }
    catch { return null; }
  }
}

function inferProtocol({ request, response, connection, message, job, invocation }) {
  if (request || response) return 'http';
  if (connection) return connection.protocol || connection.transport || (message ? 'message' : 'connection');
  if (message) return message.protocol || 'message';
  if (job) return 'job';
  if (invocation?.command) return 'console';
  return null;
}

export default HelperContextAdapter;
