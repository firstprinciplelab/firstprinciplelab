'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';



function userValue(user, key, fallback = undefined) {
  if (!user) return fallback;

  if (typeof user.get === 'function') {
    const value = user.get(key);
    return value === undefined ? fallback : value;
  }

  return user[key] === undefined ? fallback : user[key];
}

function normalizeRole(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-');
}

function directUserRoles(user) {
  const roles = new Set();

  const role = userValue(user, 'role', '');
  if (role) roles.add(normalizeRole(role));

  const list = userValue(user, 'roles', []);
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === 'string') roles.add(normalizeRole(item));
      else roles.add(normalizeRole(item?.name || item?.role || item?.role_name));
    }
  }

  return Array.from(roles).filter(Boolean);
}

function hasDirectUserRole(access, user, required) {
  if (process.env.ACCESS_USER_ROLE_FALLBACK === 'false') return false;

  const roles = directUserRoles(user);
  if (!roles.length) return false;

  if (roles.includes('super-admin')) return true;

  for (const role of required) {
    if (roles.includes(normalizeRole(role))) return true;

    if (access?.hierarchy && typeof access.hierarchy.has === 'function') {
      if (access.hierarchy.has(roles, role)) return true;
    }
  }

  return false;
}

export function createRoleMiddleware(access, roles) {
  const required = parsePipeList(roles);

  return async function accessRoleMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);

    let allowed = false;
    let source = 'access';

    if (user && access && typeof access.hasAnyRole === 'function') {
      allowed = await access.hasAnyRole(user, required, context);
    }

    // Transitional fallback:
    // Allows existing apps/users that already store `users.role = admin|staff`
    // to continue working before `model_roles` has been fully synced.
    if (!allowed && user && hasDirectUserRole(access, user, required)) {
      allowed = true;
      source = 'user.role';
    }

    const decision = allowed
      ? AccessDecision.allow('role_allowed', { user, context, source, meta: { roles: required } })
      : AccessDecision.deny('missing_role', { user, context, source, meta: { roles: required, userRoles: directUserRoles(user) } });

    req.access = { ...(req.access || {}), decision: decision.toJSON() };

    if (allowed) return next();

    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createRoleMiddleware;
