'use strict';

import { authId } from '../../contracts/authenticatable.js';
import { deepFreeze } from '../support.js';

export class IdentitySessionManager {
  constructor(options = {}) {
    this.manager = options.manager || options.sessionManager || null;
    this.registry = options.registry || this.manager?.registry || null;
    this.revocation = options.revocation || this.manager?.revocation || null;
    this.events = options.events || null;
    this.audit = options.audit || null;
  }

  currentId(session) {
    if (!session) return null;
    const value = session.id ?? session.sessionId ?? session.getId?.() ?? session.meta?.id ?? null;
    return value == null ? null : String(value);
  }

  async register(session, principal, options = {}) {
    return await this.touch(session, principal, options);
  }

  async touch(session, principal, options = {}) {
    const sessionId = options.sessionId || this.currentId(session);
    if (!sessionId || !this.registry?.touch) return null;
    const userId = principal?.subjectId ?? authId(principal?.user || principal);
    return await this.registry.touch(sessionId, {
      userId: userId == null ? null : String(userId),
      tenantId: principal?.tenantId ?? options.tenantId ?? null,
      deviceId: principal?.deviceId ?? options.deviceId ?? null,
      authLevel: principal?.assurance?.level ?? options.authLevel ?? null,
      methods: principal?.methods || options.methods || [],
      expiresAt: options.expiresAt || null,
      ipHash: options.ipHash || null,
      userAgentHash: options.userAgentHash || null,
    });
  }

  async listForUser(user, options = {}) {
    const userId = authId(user) ?? user;
    if (userId == null || !this.registry) return [];
    const ids = await this.registry.sessionsForUser?.(userId) || [];
    const output = [];
    for (const id of ids.slice(0, Number(options.limit || 500))) {
      const meta = await this.registry.meta?.(id);
      output.push({ sessionId: String(id), ...(meta || {}) });
    }
    return Object.freeze(output.map((entry) => deepFreeze(entry)));
  }

  async revoke(sessionId, options = {}) {
    if (!sessionId) return false;
    let result = false;
    if (typeof this.manager?.destroy === 'function') result = await this.manager.destroy(String(sessionId), { reason: options.reason || 'identity_revoke_session', broadcast: options.broadcast !== false });
    else result = await this.registry?.forget?.(String(sessionId));
    await this.audit?.record?.('auth:session:revoked', { sessionId: String(sessionId), reason: options.reason || 'identity_revoke_session', actorId: options.actorId || null });
    return result;
  }

  async revokeForUser(user, options = {}) {
    const userId = authId(user) ?? user;
    if (userId == null) return 0;
    if (typeof this.manager?.destroyUserSessions === 'function') return await this.manager.destroyUserSessions(String(userId), { except: options.except || options.exceptSessionId || null, reason: options.reason || 'identity_revoke_user_sessions', incrementEpoch: options.incrementEpoch !== false });
    const ids = await this.registry?.sessionsForUser?.(String(userId)) || [];
    let count = 0;
    for (const id of ids) if (!options.exceptSessionId || String(id) !== String(options.exceptSessionId)) count += (await this.revoke(id, options)) ? 1 : 0;
    return count;
  }

  async revokeOther(user, currentSessionId, options = {}) { return await this.revokeForUser(user, { ...options, exceptSessionId: currentSessionId, reason: options.reason || 'logout_other_devices' }); }
  async revokeTenant(tenantId, options = {}) {
    if (typeof this.manager?.destroyTenantSessions === 'function') return await this.manager.destroyTenantSessions(String(tenantId), { reason: options.reason || 'identity_revoke_tenant_sessions', incrementEpoch: options.incrementEpoch !== false });
    const ids = await this.registry?.sessionsForTenant?.(String(tenantId)) || [];
    let count = 0; for (const id of ids) count += (await this.revoke(id, options)) ? 1 : 0; return count;
  }
  async health() { return this.manager?.health ? await this.manager.health() : this.registry?.health ? await this.registry.health() : { ok: true, available: false }; }
  snapshot() { return deepFreeze({ manager: !!this.manager, registry: !!this.registry, revocation: !!this.revocation }); }
}

export default IdentitySessionManager;
