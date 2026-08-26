'use strict';

import { requestHeader, safeUser, sendJson } from './support.js';

export class TenantMiddleware {
  constructor(options = {}) {
    this.header = String(options.header || 'x-tenant-id').toLowerCase();
    this.required = options.required === true;
    this.maximumBytes = Math.max(8, Number(options.maximumBytes) || 256);
    this.pattern = options.pattern instanceof RegExp ? options.pattern : /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
  }

  handle(request, response, next) {
    const user = safeUser(request);
    const raw = request?.tenantId || request?.tenant?.id || request?.params?.tenant || requestHeader(request, this.header, null) || user?.tenant_id || user?.tenantId || null;
    if (raw == null || String(raw).trim() === '') {
      if (!this.required) return next();
      return sendJson(response, 400, { error: 'Bad Request', code: 'TENANT_REQUIRED', message: 'A tenant context is required.' });
    }
    const tenantId = String(raw).trim();
    if (Buffer.byteLength(tenantId) > this.maximumBytes || !this.pattern.test(tenantId)) {
      return sendJson(response, 400, { error: 'Bad Request', code: 'TENANT_INVALID', message: 'The tenant identifier is invalid.' });
    }
    request.tenantId = tenantId;
    request.tenant = request.tenant && typeof request.tenant === 'object' ? request.tenant : { id: tenantId };
    request.context = request.context && typeof request.context === 'object' ? request.context : Object.create(null);
    request.context.tenantId = tenantId;
    return next();
  }
}

export default TenantMiddleware;
