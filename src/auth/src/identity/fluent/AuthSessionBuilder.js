'use strict';

export class AuthSessionBuilder {
  constructor(auth, user) { this.auth = auth; this.user = user; this.options = { exceptCurrent: false, reason: 'user_request' }; }
  except(sessionId) { this.options.exceptSessionId = sessionId; return this; }
  exceptCurrent(context = {}) { this.options.context = context; this.options.exceptCurrent = true; return this; }
  tenant(tenantId) { this.options.tenantId = tenantId; return this; }
  because(reason) { this.options.reason = String(reason); return this; }
  async list(options = {}) { return await this.auth.identity()?.sessions?.listForUser?.(this.user, { ...this.options, ...options }) || []; }
  async revoke() {
    const sessions = this.auth.identity()?.sessions;
    if (!sessions) return { ok: false, reason: 'session_registry_unavailable' };
    let except = this.options.exceptSessionId;
    if (this.options.exceptCurrent && !except) except = this.options.context?.session?.id || this.options.context?.request?.session?.id || this.options.context?.req?.session?.id || null;
    return await sessions.revokeForUser(this.user, { ...this.options, exceptSessionId: except });
  }
}
export default AuthSessionBuilder;
