'use strict';

import { SecurityPolicyDeniedError } from '../support/errors.js';

export class EnforceSecurityPolicy {
  constructor(security, policies = [], options = {}) { this.security = security; this.policies = policies; this.options = options; }
  async handle(req, res, next) {
    const context = req?.security || await this.security.context(req, { response: res, operation: this.options.operation });
    const operation = this.options.operation || context.operation;
    const decision = await this.security.evaluate(operation, context, { policies: this.policies, ...(this.options.evaluate || {}) });
    if (decision.allowed) { if (this.options.attachDecision !== false) try { req.securityDecision = decision; } catch {} return await next(); }
    if (typeof this.options.onDenied === 'function') return await this.options.onDenied(decision, req, res, next);
    return denyResponse(res, decision, this.options);
  }
}
export function createSecurityPolicyMiddleware(security, policies = [], options = {}) { const middleware = new EnforceSecurityPolicy(security, policies, options); return middleware.handle.bind(middleware); }
function denyResponse(res, decision, options) {
  const status = decision.challenge ? (options.challengeStatus || 401) : (decision.retryAfterMs ? 429 : options.status || 403);
  if (decision.retryAfterMs && typeof res?.setHeader === 'function') res.setHeader('retry-after', String(Math.max(1, Math.ceil(decision.retryAfterMs / 1000))));
  const body = { ok: false, error: { code: decision.code, message: decision.message || (decision.challenge ? 'Additional authentication is required.' : 'The operation was denied by security policy.'), decisionId: decision.id, obligations: decision.obligations } };
  if (typeof res?.status === 'function') { const target = res.status(status); if (typeof target?.json === 'function') return target.json(body); if (typeof target?.send === 'function') return target.send(body); }
  if (typeof res?.writeHead === 'function') { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(body)); }
  throw new SecurityPolicyDeniedError(body.error.message, { code: decision.code, status, details: { decisionId: decision.id, obligations: decision.obligations } });
}
export default EnforceSecurityPolicy;
