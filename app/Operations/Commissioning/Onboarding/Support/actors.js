
'use strict';

export async function identityForEmail(context, email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  const account = await context.onboarding.identity.repository.findAccountByEmail(normalized);
  if (!account) return null;
  const identity = await context.onboarding.identity.repository.findIdentityByAccountId(account.id);
  return identity || null;
}

export function actorFromIdentity(context, identity, session = null) {
  if (!identity) return null;
  return context.onboarding.identity.actorFrom(identity, session);
}

export async function activeSession(context, accountId) {
  const sessions = await context.onboarding.identity.repository.listSessions(accountId);
  return sessions.find((entry) => entry.status === 'ACTIVE' && !entry.revokedAt) || null;
}
