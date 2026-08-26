'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createCanAnyMiddleware(access, abilities) {
  const required = parsePipeList(abilities);
  return async function accessCanAnyMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    for (const ability of required) {
      const decision = await access.inspect(user, ability, null, context);
      if (decision.allowed) {
        req.access = { ...(req.access || {}), decision: decision.toJSON() };
        return next();
      }
    }
    const decision = AccessDecision.deny('can_any_failed', { user, context, meta: { abilities: required } });
    req.access = { ...(req.access || {}), decision: decision.toJSON() };
    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createCanAnyMiddleware;
