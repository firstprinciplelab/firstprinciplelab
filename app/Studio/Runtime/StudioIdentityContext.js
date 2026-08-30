'use strict';

import { getInstitutionalRuntime } from '#app/Identity/Runtime/InstitutionalRuntime.js';
import { StudioAuthenticationError, StudioAuthorizationError } from '../Errors/StudioErrors.js';
import { expandStudioPermissions } from '../Authorization/StudioAccess.js';

async function tryMethod(target, names, args) {
  for (const name of names) {
    if (typeof target?.[name] === 'function') return target[name](...args);
  }
  return null;
}

function normalizeActor(value, req) {
  const source = value?.actor || value?.user || value?.identity || value || req?.user || null;
  if (!source) return null;
  const roles = source.roles || source.roleNames || source.membership?.roles || [];
  const permissions = expandStudioPermissions(
    roles,
    source.permissions || source.permissionNames || source.membership?.permissions || [],
  );
  return Object.freeze({
    id: String(source.id || source.accountId || source.userId || ''),
    accountId: String(source.accountId || source.id || source.userId || ''),
    membershipId: source.membershipId || source.membership?.id || null,
    organizationId: String(
      source.organizationId || source.membership?.organizationId || source.tenantId || '',
    ),
    sessionId: String(source.sessionId || req?.session?.id || req?.sessionId || ''),
    email: source.email || null,
    name: source.name || source.displayName || null,
    roles: [...roles],
    permissions,
    authenticated: true,
    raw: source,
  });
}

export async function requireStudioActor(req, res = null) {
  const runtime = getInstitutionalRuntime();
  const identity = runtime?.identity || runtime?.service || runtime?.identityService || runtime;
  const resolved = await tryMethod(identity, [
    'requireRequestIdentity', 'requireIdentity', 'authenticateRequest',
    'resolveRequestIdentity', 'resolveActor',
  ], [req, res]);
  const actor = normalizeActor(resolved, req);
  if (!actor?.id) throw new StudioAuthenticationError();
  return actor;
}

export async function assertStudioPermission(actor, permission, resource = null) {
  const runtime = getInstitutionalRuntime();
  const access = runtime?.access || runtime?.bindings?.access || runtime?.accessBridge || null;
  if (access) {
    const decision = await tryMethod(access, ['authorize', 'assert', 'can', 'allows'], [
      actor.raw || actor,
      permission,
      resource,
    ]);
    if (decision === false || decision?.allowed === false) {
      throw new StudioAuthorizationError();
    }
  }
  if (!actor.permissions.includes(permission) && !actor.roles.includes('institution.owner')) {
    throw new StudioAuthorizationError(`Missing required permission: ${permission}`);
  }
  return true;
}
