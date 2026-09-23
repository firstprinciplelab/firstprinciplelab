'use strict';

function identityRuntime(context) {
  return context.institutional?.identity
    || context.institutional?.service
    || context.onboarding?.identity
    || context.identity
    || null;
}

export function identityRepository(context) {
  return identityRuntime(context)?.repository
    || context.identityRepository
    || null;
}

export async function identityForEmail(context, email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  const repository = identityRepository(context);
  if (!repository?.findAccountByEmail) return null;
  const account = await repository.findAccountByEmail(normalized);
  if (!account) return null;
  const identity = repository.findIdentityByAccountId
    ? await repository.findIdentityByAccountId(account.id)
    : null;
  return identity || { account, memberships: [] };
}

export async function activeMembership(context, identity, organizationId) {
  if (!identity) return null;
  const memberships = Array.isArray(identity.memberships)
    ? identity.memberships
    : identity.membership
      ? [identity.membership]
      : [];
  const direct = memberships.find((item) => (
    item.organizationId === organizationId
    && item.status === 'ACTIVE'
    && !item.revokedAt
  ));
  if (direct) return direct;
  const repository = identityRepository(context);
  if (repository?.findMembership) {
    return repository.findMembership({
      accountId: identity.account?.id || identity.accountId,
      organizationId,
      status: 'ACTIVE',
    });
  }
  return null;
}

export async function activeSession(context, accountId) {
  const repository = identityRepository(context);
  if (!repository?.listSessions) return null;
  const sessions = await repository.listSessions(accountId);
  return sessions.find((entry) => entry.status === 'ACTIVE' && !entry.revokedAt) || null;
}

export function actorFromIdentity(context, identity, membership, session = null) {
  const runtime = identityRuntime(context);
  if (runtime?.actorFrom) return runtime.actorFrom({ ...identity, membership }, session);
  const account = identity?.account || identity;
  if (!account?.id || !membership?.organizationId) return null;
  return Object.freeze({
    id: account.id,
    accountId: account.id,
    authenticated: true,
    organizationId: membership.organizationId,
    membershipId: membership.id,
    sessionId: session?.id || 'commissioning-session',
    email: account.email,
    roles: membership.roles || [],
    permissions: membership.permissions || [],
    raw: { account, membership, session },
  });
}

export async function clientActor(context, client) {
  const identity = await identityForEmail(context, client.email);
  if (!identity) return null;
  const membership = await activeMembership(context, identity, client.organizationId);
  if (!membership) return null;
  const session = await activeSession(context, identity.account?.id || identity.accountId);
  return actorFromIdentity(context, identity, membership, session);
}
