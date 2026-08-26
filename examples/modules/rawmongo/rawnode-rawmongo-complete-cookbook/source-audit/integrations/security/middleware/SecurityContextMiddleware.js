'use strict';

export class SecurityContextMiddleware {
  constructor(security, options = {}) { this.security = security; this.options = options; }
  async handle(req, res, next) { const context = await this.security.context(req, { response: res, ...(this.options.context || {}) }); const property = this.options.property || this.security.configuration?.get?.('context.attachProperty') || 'security'; try { req[property] = context; } catch {} return await next(); }
}
export function createSecurityContextMiddleware(security, options = {}) { const middleware = new SecurityContextMiddleware(security, options); return middleware.handle.bind(middleware); }
export default SecurityContextMiddleware;
