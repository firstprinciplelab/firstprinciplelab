'use strict';

import {
  nowMs,
  requestHeader,
  requestMethod,
  requestPath,
  responseStatusCode,
  safeResolve,
  safeUser,
  sanitizeRecord,
} from './support.js';

export class AuditMiddleware {
  constructor(options = {}) {
    this.app = options.app || null;
    this.enabled = options.enabled !== false;
    this.eventName = options.eventName || 'http:request:audit';
    this.includeQuery = options.includeQuery === true;
    this.logger = options.logger || null;
  }

  async handle(request, response, next) {
    if (!this.enabled) return await next();
    const started = nowMs();
    const base = {
      requestId: request?.id || request?.requestId || null,
      method: requestMethod(request),
      path: requestPath(request),
      route: request?.route?.name || request?.route?.nameOrSignature || null,
      userId: String(safeUser(request)?.id || safeUser(request)?._id || '') || null,
      tenantId: request?.tenantId || request?.tenant?.id || null,
      ip: request?.ip || requestHeader(request, 'x-forwarded-for', null),
      userAgent: String(requestHeader(request, 'user-agent', '') || '').slice(0, 512) || null,
      at: Date.now(),
    };
    if (this.includeQuery) base.query = sanitizeRecord(request?.query || {});
    let error = null;
    try { return await next(); }
    catch (cause) { error = cause; throw cause; }
    finally {
      const record = {
        ...base,
        status: responseStatusCode(response),
        durationMs: Number((nowMs() - started).toFixed(3)),
        outcome: error ? 'error' : 'completed',
        error: error ? { code: error.code || null, name: error.name || 'Error', message: error.expose === true ? error.message : null } : null,
      };
      const events = safeResolve(this.app, 'events', null);
      try {
        if (typeof events?.dispatch === 'function') await events.dispatch(this.eventName, record);
        else events?.emit?.(this.eventName, record);
      } catch {}
      const logger = this.logger || safeResolve(this.app, 'logger', null);
      try { logger?.info?.('[MiddlewareAudit] HTTP request completed.', record); } catch {}
    }
  }
}

export default AuditMiddleware;
