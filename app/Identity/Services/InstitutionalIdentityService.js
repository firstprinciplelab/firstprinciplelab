'use strict';

import {
  AuthenticationFailedError, AuthenticationRequiredError, AuthorizationDeniedError,
  GovernanceExceptionRequiredError, IdentityConfigurationError, IdentityValidationError,
  RecentAuthenticationRequiredError,
} from '../Errors/IdentityErrors.js';
import { OWNER_INITIAL_ROLES, INSTITUTIONAL_ROLES, permissionsForRoles } from '../Definitions/InstitutionalAccess.js';
import { normalizeEmail, normalizeName, stableId, nowIso, deepFreeze } from '../Support/canonical.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requestMeta(req) {
  return {
    requestId: req?.id ?? req?.requestId ?? req?.context?.requestId ?? null,
    correlationId: req?.correlationId ?? req?.context?.correlationId ?? null,
    ip: req?.ip ?? req?.socket?.remoteAddress ?? null,
    userAgent: typeof req?.header === 'function' ? req.header('user-agent') : req?.headers?.['user-agent'] ?? null,
  };
}

export default class InstitutionalIdentityService {
  constructor({ repository, hash, session, auth, access, audit, config, clock = Date }) {
    this.repository = repository; this.hash = hash; this.session = session; this.auth = auth;
    this.access = access; this.audit = audit; this.config = config; this.clock = clock;
  }

  async createOwner({ email, name, password, createdBy = 'bootstrap' }) {
    const normalizedEmail = normalizeEmail(email);
    const displayName = normalizeName(name);
    if (!EMAIL.test(normalizedEmail)) throw new IdentityValidationError('A valid owner email address is required.');
    if (!displayName) throw new IdentityValidationError('The owner name is required.');
    if (String(password || '').length < this.config.security.minimumPasswordLength) {
      throw new IdentityValidationError(`The owner password must contain at least ${this.config.security.minimumPasswordLength} characters.`);
    }
    if (!this.config.bootstrap.allowOwnerBootstrap) throw new AuthorizationDeniedError('Owner bootstrap is disabled.');

    const passwordHash = await this.hash.hash(String(password));
    const recordedAt = nowIso(this.clock);
    const organization = { ...this.config.organization, type: 'INSTITUTION', createdAt: recordedAt, updatedAt: recordedAt };
    const person = { id: stableId('fpl-person'), displayName, status: 'ACTIVE', createdAt: recordedAt, updatedAt: recordedAt };
    const account = {
      id: stableId('fpl-account'), personId: person.id, email: normalizedEmail, normalizedEmail,
      passwordHash, status: 'ACTIVE', emailVerifiedAt: null, credentialVersion: 1,
      createdAt: recordedAt, updatedAt: recordedAt,
    };
    const roles = [...OWNER_INITIAL_ROLES];
    const permissions = permissionsForRoles(roles);
    const membership = {
      id: stableId('fpl-membership'), organizationId: organization.id, accountId: account.id,
      personId: person.id, status: 'ACTIVE', roles, permissions, joinedAt: recordedAt,
      createdAt: recordedAt, updatedAt: recordedAt,
    };

    const bundle = await this.repository.transaction(async ({ session }) => {
      const created = await this.repository.createOwnerBundle({ organization, person, account, membership }, { session });
      await this.audit.append({ type: 'identity.owner.created', actorId: createdBy, organizationId: organization.id, subjectType: 'account', subjectId: account.id, details: { email: normalizedEmail, roles } }, { session });
      await this.repository.appendOutbox({ id: stableId('fpl-outbox'), type: 'InstitutionOwnerCreated', status: 'PENDING', aggregateId: account.id, payload: { accountId: account.id, organizationId: organization.id }, attempts: 0, createdAt: recordedAt }, { session });
      return created;
    });

    await this.access.synchronize({ actorId: account.id, organizationId: organization.id, roles, permissions });
    return this.publicIdentity(bundle);
  }

  async provisionInvitedMember({ invitationId, organizationId, email, name, roles = [], password }) {
    const normalizedEmail = normalizeEmail(email);
    const displayName = normalizeName(name || email);
    const normalizedRoles = [...new Set((roles || []).map(String).map((value) => value.trim()).filter(Boolean))];
    const invitationKey = invitationId == null ? null : String(invitationId);
    if (!EMAIL.test(normalizedEmail)) throw new IdentityValidationError('A valid invitation email address is required.');
    if (!displayName) throw new IdentityValidationError('The invited member name is required.');
    if (!organizationId) throw new IdentityValidationError('The invited member organization is required.');
    if (!normalizedRoles.length) throw new IdentityValidationError('At least one institutional role is required.');
    if (String(password || '').length < this.config.security.minimumPasswordLength) {
      throw new IdentityValidationError(`The invited-member password must contain at least ${this.config.security.minimumPasswordLength} characters.`);
    }

    // Recover safely from a cross-repository partial acceptance. The identity
    // bundle is authoritative by invitation ID, so a retry can finalize the
    // invitation without creating a second account or membership.
    if (invitationKey) {
      const existingMembership = await this.repository.findMembership({ invitationId: invitationKey });
      if (existingMembership) {
        const identity = await this.repository.findIdentityByAccountId(existingMembership.accountId);
        const existingRoles = new Set(existingMembership.roles || []);
        const sameRoles = existingRoles.size === normalizedRoles.length
          && normalizedRoles.every((role) => existingRoles.has(role));
        const valid = identity?.account
          && String(existingMembership.organizationId) === String(organizationId)
          && normalizeEmail(identity.account.email) === normalizedEmail
          && String(existingMembership.status || '').toUpperCase() === 'ACTIVE'
          && sameRoles;
        if (!valid) {
          throw new IdentityValidationError('Existing invitation provisioning authority conflicts with the requested identity or membership.');
        }
        const permissions = [...(existingMembership.permissions || permissionsForRoles(normalizedRoles))];
        await this.access.synchronize({
          actorId: identity.account.id,
          organizationId: existingMembership.organizationId,
          roles: normalizedRoles,
          permissions,
        });
        return {
          account: identity.account,
          person: identity.person,
          membership: existingMembership,
          organization: identity.organization || null,
          created: false,
          recovered: true,
        };
      }
    }

    if (await this.repository.findAccountByEmail(normalizedEmail)) {
      throw new IdentityValidationError('An institutional account already exists for this email address. Sign in before accepting additional membership authority.');
    }

    const recordedAt = nowIso(this.clock);
    const passwordHash = await this.hash.hash(String(password));
    const permissions = permissionsForRoles(normalizedRoles);
    const person = {
      id: stableId('fpl-person'), displayName, email: normalizedEmail, status: 'ACTIVE',
      createdAt: recordedAt, updatedAt: recordedAt, version: 1,
    };
    const account = {
      id: stableId('fpl-account'), personId: person.id, email: normalizedEmail,
      normalizedEmail, passwordHash, status: 'ACTIVE', emailVerifiedAt: recordedAt,
      credentialVersion: 1, createdAt: recordedAt, updatedAt: recordedAt, version: 1,
    };
    const membership = {
      id: stableId('fpl-membership'), organizationId: String(organizationId), accountId: account.id,
      personId: person.id, status: 'ACTIVE', roles: normalizedRoles, permissions,
      invitationId: invitationKey, joinedAt: recordedAt, createdAt: recordedAt,
      updatedAt: recordedAt, version: 1,
    };

    await this.repository.transaction(async ({ session }) => {
      await this.repository.createPerson(person, { session });
      await this.repository.createAccount(account, { session });
      await this.repository.createMembership(membership, { session });
      await this.audit.append({
        type: 'identity.invitation.accepted', actorId: account.id,
        organizationId: membership.organizationId, subjectType: 'membership',
        subjectId: membership.id, details: { invitationId: invitationKey, roles: normalizedRoles },
      }, { session });
      await this.repository.appendOutbox({
        id: stableId('fpl-outbox'), type: 'InstitutionMemberOnboarded', status: 'PENDING',
        aggregateId: membership.id, payload: {
          accountId: account.id, membershipId: membership.id,
          organizationId: membership.organizationId, roles: normalizedRoles,
        }, attempts: 0, createdAt: recordedAt,
      }, { session });
    });

    await this.access.synchronize({
      actorId: account.id, organizationId: membership.organizationId,
      roles: normalizedRoles, permissions,
    });
    const identity = await this.repository.findIdentityByAccountId(account.id);
    return { account, person, membership, organization: identity?.organization || null, created: true, recovered: false };
  }

  async acceptInvitation(input) {
    return this.provisionInvitedMember(input);
  }

  async findMembership(idOrQuery) {
    return this.repository.findMembership(typeof idOrQuery === 'string' ? { id: idOrQuery } : idOrQuery);
  }

  async offboardMembership(actor, { membershipId, reason }) {
    await this.authorize(actor, 'identity.members.offboard');
    this.requireRecentAuthentication(actor);
    const normalizedReason = String(reason || '').trim();
    if (normalizedReason.length < 20) throw new IdentityValidationError('The offboarding reason must contain at least 20 characters.');
    const current = await this.repository.findMembership({ id: String(membershipId) });
    if (!current) return null;
    if (String(current.organizationId) !== String(actor.organizationId)) throw new AuthorizationDeniedError();
    if (String(current.accountId) === String(actor.id)) throw new AuthorizationDeniedError('Self-offboarding is not permitted through the routine membership lifecycle.');
    if ((current.roles || []).includes(INSTITUTIONAL_ROLES.OWNER)) {
      throw new AuthorizationDeniedError('Institution-owner offboarding requires a separately governed ownership-transfer procedure.');
    }
    if (String(current.status || '').toUpperCase() === 'REVOKED') {
      await this.access.synchronize({ actorId: current.accountId, organizationId: current.organizationId, roles: [], permissions: [] });
      return { membership: current, sessionsRevoked: 0, alreadyRevoked: true };
    }

    const revokedAt = nowIso(this.clock);
    const result = await this.repository.transaction(async ({ session }) => {
      const membership = await this.repository.updateMembership(current.id, {
        status: 'REVOKED', revokedAt, revokedBy: actor.id, revocationReason: normalizedReason,
      }, current.version, { session });
      const sessions = await this.repository.listSessions(current.accountId, { session });
      let sessionsRevoked = 0;
      for (const record of sessions) {
        if (record.status !== 'ACTIVE') continue;
        await this.repository.revokeSession(record.id, {
          revokedAt, revokedBy: actor.id, reason: 'MEMBER_OFFBOARDED',
        }, { session });
        sessionsRevoked += 1;
      }
      await this.audit.append({
        type: 'identity.membership.offboarded', actorId: actor.id,
        organizationId: current.organizationId, subjectType: 'membership',
        subjectId: current.id, details: { reason: normalizedReason, sessionsRevoked },
      }, { session });
      await this.repository.appendOutbox({
        id: stableId('fpl-outbox'), type: 'InstitutionMemberOffboarded', status: 'PENDING',
        aggregateId: current.id, payload: {
          membershipId: current.id, accountId: current.accountId,
          organizationId: current.organizationId,
        }, attempts: 0, createdAt: revokedAt,
      }, { session });
      return { membership, sessionsRevoked, alreadyRevoked: false };
    });
    await this.access.synchronize({ actorId: current.accountId, organizationId: current.organizationId, roles: [], permissions: [] });
    return result;
  }

  publicIdentity(identity) {
    if (!identity) return null;
    const membership = identity.membership ?? identity.memberships?.[0];
    return deepFreeze({
      id: identity.account?.id, accountId: identity.account?.id, personId: identity.person?.id,
      displayName: identity.person?.displayName, email: identity.account?.email,
      organizationId: membership?.organizationId ?? identity.organization?.id,
      organizationName: identity.organization?.name,
      roles: [...(membership?.roles || [])], permissions: [...(membership?.permissions || [])],
      status: identity.account?.status,
    });
  }

  async signIn(req, { email, password }) {
    const normalizedEmail = normalizeEmail(email);
    const meta = requestMeta(req);
    const account = await this.repository.findAccountByEmail(normalizedEmail);
    const valid = account && account.status === 'ACTIVE' && await this.hash.verify(String(password || ''), account.passwordHash);
    if (!valid) {
      await this.audit.append({ type: 'identity.sign-in.failed', actorId: null, subjectType: 'account', subjectId: account?.id || null, requestId: meta.requestId, correlationId: meta.correlationId, result: 'DENIED', details: { normalizedEmail, ip: meta.ip } });
      throw new AuthenticationFailedError();
    }

    const identity = await this.repository.findIdentityByAccountId(account.id);
    if (!identity?.memberships?.length) throw new AuthorizationDeniedError('This account has no active institutional membership.');
    const sessionId = await this.session.rotate(req);
    const authenticatedAt = nowIso(this.clock);
    const absoluteExpiresAt = new Date(this.clock.now() + this.config.session.absoluteSeconds * 1000).toISOString();
    const inactivityExpiresAt = new Date(this.clock.now() + this.config.session.inactivitySeconds * 1000).toISOString();
    const sessionRecord = {
      id: sessionId, accountId: account.id, organizationId: identity.memberships[0].organizationId,
      status: 'ACTIVE', authenticatedAt, lastStepUpAt: authenticatedAt, lastSeenAt: authenticatedAt,
      absoluteExpiresAt, inactivityExpiresAt, ip: meta.ip, userAgent: meta.userAgent,
      createdAt: authenticatedAt, revokedAt: null,
    };
    await this.repository.transaction(async ({ session }) => {
      await this.repository.createSession(sessionRecord, { session });
      await this.audit.append({ type: 'identity.sign-in.succeeded', actorId: account.id, organizationId: sessionRecord.organizationId, subjectType: 'session', subjectId: sessionId, requestId: meta.requestId, correlationId: meta.correlationId, details: { ip: meta.ip } }, { session });
    });
    await this.session.set(req, this.config.session.key, { accountId: account.id, sessionId, credentialVersion: account.credentialVersion });
    await this.auth.login(req, this.publicIdentity(identity));
    return this.resolveActor(req, { touch: false });
  }

  async resolveActor(req, { required = true, touch = true } = {}) {
    const token = await this.session.get(req, this.config.session.key);
    if (!token?.accountId || !token?.sessionId) {
      const rawNodeUser = await this.auth.user(req);
      if (!rawNodeUser) { if (required) throw new AuthenticationRequiredError(); return null; }
      const identity = await this.repository.findIdentityByAccountId(rawNodeUser.id ?? rawNodeUser.accountId);
      if (!identity) { if (required) throw new AuthenticationRequiredError(); return null; }
      return this.actorFrom(identity, null);
    }
    const record = await this.repository.getSession(token.sessionId);
    const now = this.clock.now();
    if (!record || record.status !== 'ACTIVE' || record.revokedAt || Date.parse(record.absoluteExpiresAt) <= now || Date.parse(record.inactivityExpiresAt) <= now) {
      await this.session.remove(req, this.config.session.key);
      if (required) throw new AuthenticationRequiredError('The institutional session is no longer active.');
      return null;
    }
    const identity = await this.repository.findIdentityByAccountId(token.accountId);
    if (!identity || identity.account.credentialVersion !== token.credentialVersion) throw new AuthenticationRequiredError('The session credential version is no longer valid.');
    if (touch) await this.repository.touchSession(record.id, { lastSeenAt: nowIso(this.clock), inactivityExpiresAt: new Date(now + this.config.session.inactivitySeconds * 1000).toISOString() });
    return this.actorFrom(identity, record);
  }

  actorFrom(identity, sessionRecord) {
    const membership = identity.memberships[0];
    return deepFreeze({
      id: identity.account.id, accountId: identity.account.id, personId: identity.person.id,
      displayName: identity.person.displayName, email: identity.account.email,
      organizationId: membership.organizationId, organizationName: identity.organization?.name,
      roles: [...membership.roles], permissions: [...membership.permissions],
      sessionId: sessionRecord?.id ?? null, authenticatedAt: sessionRecord?.authenticatedAt ?? null,
      lastStepUpAt: sessionRecord?.lastStepUpAt ?? null,
      isOwner: membership.roles.includes(INSTITUTIONAL_ROLES.OWNER),
    });
  }

  async signOut(req, actor = null) {
    const token = await this.session.get(req, this.config.session.key);
    if (token?.sessionId) await this.repository.revokeSession(token.sessionId, { revokedAt: nowIso(this.clock), revokedBy: actor?.id || token.accountId, reason: 'SIGN_OUT' });
    await this.audit.append({ type: 'identity.sign-out', actorId: actor?.id || token?.accountId || null, organizationId: actor?.organizationId || null, subjectType: 'session', subjectId: token?.sessionId || null });
    await this.auth.logout(req);
    await this.session.remove(req, this.config.session.key);
    await this.session.destroy(req);
  }

  async can(actor, permission, resource = null) {
    if (!actor) return false;
    if (!actor.permissions.includes(permission)) return false;
    return this.access.can(actor, permission, resource);
  }

  async authorize(actor, permission, resource = null) {
    if (!await this.can(actor, permission, resource)) throw new AuthorizationDeniedError();
    return true;
  }

  requireRecentAuthentication(actor) {
    const at = Date.parse(actor?.lastStepUpAt || actor?.authenticatedAt || '');
    if (!Number.isFinite(at) || this.clock.now() - at > this.config.session.recentAuthenticationSeconds * 1000) throw new RecentAuthenticationRequiredError();
    return true;
  }

  async listSessions(actor) {
    await this.authorize(actor, 'workspace.security.read');
    return this.repository.listSessions(actor.accountId);
  }

  async revokeSession(actor, sessionId, reason = 'USER_REQUEST') {
    await this.authorize(actor, 'workspace.sessions.revoke');
    const target = await this.repository.getSession(sessionId);
    if (!target || target.accountId !== actor.accountId) throw new AuthorizationDeniedError();
    const revoked = await this.repository.revokeSession(sessionId, { revokedAt: nowIso(this.clock), revokedBy: actor.id, reason });
    await this.audit.append({ type: 'identity.session.revoked', actorId: actor.id, organizationId: actor.organizationId, subjectType: 'session', subjectId: sessionId, details: { reason } });
    return revoked;
  }

  async issueGovernanceException(actor, { instanceId, transition, subjectRevisionId, reason }) {
    if (!this.config.security.allowOwnerGovernanceException) throw new GovernanceExceptionRequiredError('Owner governance exceptions are disabled.');
    await this.authorize(actor, 'governance.exception.issue');
    this.requireRecentAuthentication(actor);
    if (!actor.isOwner) throw new AuthorizationDeniedError('Only the institution owner may issue this exception in single-owner mode.');
    const normalizedReason = String(reason || '').trim();
    if (normalizedReason.length < 30) throw new IdentityValidationError('The governance-exception reason must contain at least 30 characters.');
    const createdAt = nowIso(this.clock);
    const record = {
      id: stableId('fpl-governance-exception'), organizationId: actor.organizationId,
      actorId: actor.id, instanceId, transition, subjectRevisionId,
      reason: normalizedReason, status: 'ACTIVE', createdAt,
      expiresAt: new Date(this.clock.now() + this.config.security.governanceExceptionSeconds * 1000).toISOString(),
      consumedAt: null,
    };
    await this.repository.transaction(async ({ session }) => {
      await this.repository.createGovernanceException(record, { session });
      await this.audit.append({ type: 'governance.exception.issued', actorId: actor.id, organizationId: actor.organizationId, subjectType: 'workflow-instance', subjectId: instanceId, details: { exceptionId: record.id, transition, subjectRevisionId, reason: normalizedReason } }, { session });
    });
    return record;
  }

  async consumeGovernanceException(actor, exceptionId, { instanceId, transition, subjectRevisionId, transitionId = null }) {
    const record = await this.repository.getGovernanceException(exceptionId);
    if (!record || record.status !== 'ACTIVE' || Date.parse(record.expiresAt) <= this.clock.now()) throw new GovernanceExceptionRequiredError('The governance exception is missing, expired, or already consumed.');
    if (record.actorId !== actor.id || record.instanceId !== instanceId || record.transition !== transition || record.subjectRevisionId !== subjectRevisionId) throw new AuthorizationDeniedError('The governance exception does not match this transition.');
    const consumedAt = nowIso(this.clock);
    const consumed = await this.repository.consumeGovernanceException(exceptionId, { consumedAt, consumedBy: actor.id, transitionId });
    await this.audit.append({ type: 'governance.exception.consumed', actorId: actor.id, organizationId: actor.organizationId, subjectType: 'workflow-instance', subjectId: instanceId, details: { exceptionId, transition, subjectRevisionId } });
    return consumed;
  }
}
