'use strict';

import { hasRole, requestHeader, requestPath, safeEqual, safeUser, sendJson, sendText } from './support.js';

export class MaintenanceMiddleware {
  constructor(options = {}) {
    this.enabled = options.enabled === true;
    this.retryAfterSeconds = Math.max(1, Number(options.retryAfterSeconds) || 60);
    this.message = options.message || 'The application is temporarily unavailable for maintenance.';
    this.allowedPaths = new Set((options.allowedPaths || ['/health', '/ready']).map(String));
    this.allowedRoles = (options.allowedRoles || ['super-admin']).map((entry) => String(entry).toLowerCase());
    this.bypassHeader = String(options.bypassHeader || 'x-rawnode-maintenance-bypass').toLowerCase();
    this.bypassToken = options.bypassToken || null;
  }

  handle(request, response, next) {
    if (!this.enabled) return next();
    const path = requestPath(request);
    if (this.allowedPaths.has(path)) return next();
    if (hasRole(safeUser(request), this.allowedRoles)) return next();
    if (this.bypassToken && safeEqual(requestHeader(request, this.bypassHeader, ''), this.bypassToken)) return next();
    try { (response?.raw || response)?.setHeader?.('retry-after', String(this.retryAfterSeconds)); } catch {}
    const acceptsJson = String(requestHeader(request, 'accept', '')).includes('application/json');
    const payload = { error: 'Service Unavailable', code: 'APPLICATION_MAINTENANCE', message: this.message, retryAfter: this.retryAfterSeconds };
    return acceptsJson ? sendJson(response, 503, payload) : sendText(response, 503, this.message);
  }
}

export default MaintenanceMiddleware;
