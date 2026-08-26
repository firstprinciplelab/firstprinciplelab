'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { AuthPrincipal } from '../principal/AuthPrincipal.js';
import { deepFreeze } from '../support.js';

export class ImpersonationManager {
  constructor(options = {}) {
    this.gate = options.gate || null;
    this.audit = options.audit || null;
    this.maxDurationMs = Math.max(1_000, Number(options.maxDurationMs ?? 60 * 60 * 1000));
    this.requireReason = options.requireReason !== false;
    this.allowedAbility = options.ability || 'auth.impersonate';
  }

  async start(actor, subject, options = {}) {
    if (!actor || !subject) throw new TypeError('Impersonation requires actor and subject users.');
    const actorId = authId(actor); const subjectId = authId(subject);
    if (actorId == null || subjectId == null) throw new TypeError('Impersonation users require authentication identifiers.');
    const reason = String(options.reason || '').trim();
    if (this.requireReason && !reason) throw Object.assign(new Error('Impersonation requires an auditable reason.'), { code: 'AUTH_IMPERSONATION_REASON_REQUIRED', status: 422 });
    if (this.gate && options.authorize !== false) await this.gate.authorize(this.allowedAbility, actor, subject, options);
    const duration = Math.min(this.maxDurationMs, Math.max(1_000, Number(options.durationMs || this.maxDurationMs)));
    const principal = AuthPrincipal.fromUser(subject, {
      guard: options.guard || 'web', mechanism: options.mechanism || 'impersonation', methods: [...(options.methods || ['impersonation'])],
      assurance: options.assurance || 'single-factor', actor, actorId, tenantId: options.tenantId, teamId: options.teamId,
      authenticatedAt: new Date(), expiresAt: new Date(Date.now() + duration),
      metadata: { impersonation: { reason, ticket: options.ticket || null, scope: [...(options.scope || [])], startedAt: new Date().toISOString() } },
    });
    await this.audit?.record?.('auth:impersonation:started', { actorId: String(actorId), subjectId: String(subjectId), reason, ticket: options.ticket || null, tenantId: options.tenantId || null });
    return principal;
  }

  async stop(principal, options = {}) {
    if (!principal?.impersonating) return deepFreeze({ ok: false, reason: 'not_impersonating' });
    await this.audit?.record?.('auth:impersonation:stopped', { actorId: principal.actorId, subjectId: principal.subjectId, reason: options.reason || 'completed' });
    return deepFreeze({ ok: true, actor: principal.actor, actorId: principal.actorId, subjectId: principal.subjectId });
  }
}
export default ImpersonationManager;
