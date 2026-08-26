'use strict';

import { modelId, normalizeGuard, normalizeNullableId, safeResolve, sanitizeObject } from './support/normalize.js';

function header(req, name) {
  const headers = req?.headers || {};
  return headers[name] || headers[name.toLowerCase()] || headers[name.toUpperCase()] || null;
}

function wantsJson(req, force = false) {
  if (force) return true;
  const accept = String(header(req, 'accept') || '').toLowerCase();
  const xhr = String(header(req, 'x-requested-with') || '').toLowerCase();
  const path = String(req?.url || req?.path || '');
  return accept.includes('application/json') || xhr === 'xmlhttprequest' || path.startsWith('/api/');
}

export class AccessContext {
  constructor(data = {}) {
    Object.assign(this, data);
    this.kind = data.kind || 'manual';
    this.guard = normalizeGuard(data.guard || data.guardName || 'web');
    this.tenantId = normalizeNullableId(data.tenantId ?? data.tenant_id);
    this.teamId = normalizeNullableId(data.teamId ?? data.team_id);
    this.actor = data.actor || data.user || null;
    this.actorId = normalizeNullableId(data.actorId ?? modelId(this.actor));
    this.requestId = data.requestId || data.request_id || null;
    this.meta = sanitizeObject(data.meta || {});
  }

  static from(input = {}, overrides = {}) {
    if (input instanceof AccessContext) return new AccessContext({ ...input, ...overrides });
    if (input?.req || input?.request || input?.headers || input?.method) {
      const req = input.req || input.request || input;
      return AccessContext.fromRequest(req, overrides);
    }
    if (input?.socket || input?.connection) return AccessContext.fromSocket(input.socket || input.connection, overrides);
    return new AccessContext({ ...input, ...overrides });
  }

  static fromRequest(req, overrides = {}) {
    const user = overrides.user || req?.user || null;
    const guard = overrides.guard || req?.guard || req?.auth?.name || req?.auth?.guard || 'web';
    return new AccessContext({
      kind: 'http',
      req,
      request: req,
      res: overrides.res || req?.res || null,
      user,
      actor: user,
      guard,
      method: String(req?.method || '').toUpperCase(),
      path: typeof req?.path === 'function' ? req.path() : (req?.path || req?.url || ''),
      ip: req?.clientIp || req?.ip || req?.socket?.remoteAddress || req?.raw?.socket?.remoteAddress || null,
      userAgent: header(req, 'user-agent'),
      requestId: header(req, 'x-request-id') || req?.id || null,
      tenantId: overrides.tenantId ?? req?.tenant_id ?? req?.tenantId ?? req?.params?.tenant ?? req?.headers?.['x-tenant-id'],
      teamId: overrides.teamId ?? req?.team_id ?? req?.teamId ?? req?.params?.team ?? req?.headers?.['x-team-id'],
      wantsJson: wantsJson(req, overrides.json === true),
      params: req?.params || {},
      query: req?.query || {},
      meta: overrides.meta,
      ...overrides,
    });
  }

  static fromSocket(socket, overrides = {}) {
    return new AccessContext({
      kind: 'ws',
      socket,
      user: overrides.user || socket?.user || socket?.auth?.user || null,
      actor: overrides.user || socket?.user || socket?.auth?.user || null,
      guard: overrides.guard || socket?.guard || 'ws',
      ip: socket?.ip || socket?.remoteAddress || socket?.request?.socket?.remoteAddress || null,
      tenantId: overrides.tenantId ?? socket?.tenant_id ?? socket?.tenantId,
      teamId: overrides.teamId ?? socket?.team_id ?? socket?.teamId,
      ...overrides,
    });
  }

  static cli(overrides = {}) {
    return new AccessContext({ kind: 'cli', guard: 'cli', ...overrides });
  }

  with(overrides = {}) {
    return new AccessContext({ ...this, ...overrides });
  }
}

export default AccessContext;
