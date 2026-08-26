'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createPermissionMiddleware(access, permissions) {
  const required = parsePipeList(permissions);
  return async function accessPermissionMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    for (const permission of required) {
      const decision = await access.inspect(user, permission, null, context);
      if (decision.allowed) {
        req.access = { ...(req.access || {}), decision: decision.toJSON() };
        return next();
      }
    }
    const decision = AccessDecision.deny('missing_permission', { user, context, meta: { permissions: required } });
    req.access = { ...(req.access || {}), decision: decision.toJSON() };
    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createPermissionMiddleware;
