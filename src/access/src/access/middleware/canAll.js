'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createCanAllMiddleware(access, abilities) {
  const required = parsePipeList(abilities);
  return async function accessCanAllMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    for (const ability of required) {
      const decision = await access.inspect(user, ability, null, context);
      if (!decision.allowed) {
        req.access = { ...(req.access || {}), decision: decision.toJSON() };
        return deny(req, res, decision, access.config?.middleware || {});
      }
    }
    req.access = { ...(req.access || {}), decision: AccessDecision.allow('can_all_allowed', { user, context, meta: { abilities: required } }).toJSON() };
    return next();
  };
}

export default createCanAllMiddleware;
