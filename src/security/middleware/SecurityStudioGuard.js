'use strict';

import { SecurityPolicyDeniedError } from '../support/errors.js';

export class SecurityStudioGuard {
  constructor(security, options = {}) { this.security = security; this.options = options; }
  async handle(req, res, next) {
    const context = req?.security || await this.security.context(req, { response: res, operation: 'security.studio.access' });
    const local = isLocal(context.network?.ip);
    if ((this.options.requireLocal ?? this.security.configuration?.get?.('studio.requireLocal', true)) && !local) return deny(res, 'SECURITY_STUDIO_LOCAL_ONLY', 403);
    if (this.options.authorize) { const allowed = await this.options.authorize(context, req); if (!allowed) return deny(res, 'SECURITY_STUDIO_FORBIDDEN', 403); }
    else if (!local && !context.assurance?.authenticated) return deny(res, 'SECURITY_STUDIO_AUTH_REQUIRED', 401);
    return await next();
  }
}
function isLocal(ip) { const value = String(ip || '').replace(/^::ffff:/, ''); return value === '127.0.0.1' || value === '::1' || value === 'localhost'; }
function deny(res, code, status) { const body = { ok: false, error: { code, message: 'Security Studio access was denied.' } }; if (typeof res?.status === 'function') return res.status(status).json?.(body) ?? res.status(status).send?.(body); if (typeof res?.writeHead === 'function') { res.writeHead(status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(body)); } throw new SecurityPolicyDeniedError(body.error.message, { code, status }); }
export default SecurityStudioGuard;
