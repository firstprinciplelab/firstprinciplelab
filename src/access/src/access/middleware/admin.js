'use strict';

// src/access/middleware/admin.js

import { AccessContext } from '../AccessContext.js';
import AccessDecision from '../AccessDecision.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';

function unique(values = []) {
  const out = [];
  const seen = new Set();

  for (const value of values) {
    const item = String(value || '').trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }

  return out;
}

function list(value) {
  if (value == null || value === false) return [];
  if (Array.isArray(value)) return unique(value);
  return unique(parsePipeList(value));
}

function adminOptions(access, routeRolesOrOptions = null, maybeOptions = {}) {
  const config = access?.config || {};
  const admin = config.admin || {};

  const explicitOptions = routeRolesOrOptions && typeof routeRolesOrOptions === 'object' && !Array.isArray(routeRolesOrOptions)
    ? routeRolesOrOptions
    : maybeOptions;

  const routeRoles = routeRolesOrOptions && typeof routeRolesOrOptions !== 'object'
    ? list(routeRolesOrOptions)
    : [];

  const superRole = config.superAdmin?.role || 'super-admin';
  const configuredRoles = list(explicitOptions.roles ?? admin.roles);
  const fallbackRoles = unique([superRole, 'admin']);

  const roles = routeRoles.length
    ? routeRoles
    : unique([...configuredRoles, ...fallbackRoles]);

  const configuredPermissions = explicitOptions.permissions ?? explicitOptions.permission ?? admin.permissions ?? admin.permission;
  const permissions = list(configuredPermissions ?? 'admin.access');

  const mode = String(explicitOptions.mode || admin.mode || 'any').trim().toLowerCase() === 'all'
    ? 'all'
    : 'any';

  return {
    roles,
    permissions,
    mode,
    middleware: admin.middleware || {},
  };
}

/**
 * Create a first-class RawNode admin middleware.
 *
 * Default behavior:
 * - allow any user with role `super-admin` or `admin`
 * - allow any user with permission `admin.access`
 * - respect tenant/team/guard context from AccessContext.fromRequest(req)
 * - attach safe decision metadata to req.access
 *
 * Route examples:
 *   .middleware(['auth', 'admin'])
 *   .middleware(['auth', 'admin:owner|admin'])
 *   .middleware(['auth', 'access.admin'])
 */
export function createAdminMiddleware(access, routeRolesOrOptions = null, maybeOptions = {}) {
  return async function accessAdminMiddleware(req, res, next) {
    const context = AccessContext.fromRequest(req);
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const options = adminOptions(access, routeRolesOrOptions, maybeOptions);

    if (!user) {
      const decision = AccessDecision.deny('guest', {
        user,
        context,
        meta: { roles: options.roles, permissions: options.permissions, middleware: 'admin' },
      });

      req.access = { ...(req.access || {}), decision: decision.toJSON(), admin: decision.toJSON() };
      return deny(req, res, decision, { ...(access?.config?.middleware || {}), ...options.middleware });
    }

    let roleAllowed = false;
    if (options.roles.length && typeof access?.hasAnyRole === 'function') {
      roleAllowed = await access.hasAnyRole(user, options.roles, context);
    }

    let permissionAllowed = false;
    let matchedPermission = null;

    if (options.permissions.length && typeof access?.inspect === 'function') {
      for (const permission of options.permissions) {
        const permissionDecision = await access.inspect(user, permission, null, context);
        if (permissionDecision?.allowed) {
          permissionAllowed = true;
          matchedPermission = permissionDecision.toJSON?.() || permissionDecision;
          break;
        }
      }
    }

    const allowed = options.mode === 'all'
      ? roleAllowed && (options.permissions.length === 0 || permissionAllowed)
      : roleAllowed || permissionAllowed;

    const decision = allowed
      ? AccessDecision.allow('admin_allowed', {
          user,
          context,
          source: permissionAllowed ? 'permission' : 'role',
          meta: {
            roles: options.roles,
            permissions: options.permissions,
            roleAllowed,
            permissionAllowed,
            matchedPermission,
            middleware: 'admin',
          },
        })
      : AccessDecision.deny('admin_required', {
          user,
          context,
          meta: {
            roles: options.roles,
            permissions: options.permissions,
            roleAllowed,
            permissionAllowed,
            middleware: 'admin',
          },
        });

    req.access = { ...(req.access || {}), decision: decision.toJSON(), admin: decision.toJSON() };

    if (allowed) return next();
    return deny(req, res, decision, { ...(access?.config?.middleware || {}), ...options.middleware });
  };
}

export default createAdminMiddleware;