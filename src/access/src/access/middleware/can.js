'use strict';

import { AccessContext } from '../AccessContext.js';

export function resolveRouteArgs(req, names = []) {
  return names.map((name) => {
    const key = String(name || '').trim();
    if (!key) return undefined;
    return req?.params?.[key] ?? req?.routeParams?.[key] ?? req?.body?.[key] ?? req?.query?.[key] ?? req?.[key];
  });
}

export function deny(req, res, decision, options = {}) {
  req.access = { ...(req.access || {}), decision: decision?.toJSON?.() || decision };
  const expose = process.env.NODE_ENV !== 'production' || options.exposeReasonInProduction === true;
  const body = {
    error: 'Forbidden',
    code: 'access_denied',
    ...(expose ? { reason: decision?.reason } : {}),
  };
  const wantsJson = options.json === true || AccessContext.fromRequest(req).wantsJson;
  if (wantsJson && res?.status && res?.json) return res.status(403).json(body);
  if (wantsJson && res?.setHeader) {
    res.statusCode = 403;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify(body));
  }
  if (options.forbiddenRedirectTo && res?.redirect) return res.redirect(options.forbiddenRedirectTo);
  if (res?.status && res?.send) return res.status(403).send('Forbidden');
  res.statusCode = 403;
  return res.end?.('Forbidden');
}

export async function resolveUser(req, auth) {
  if (req?.user) return req.user;
  if (req?.auth?.user) return req.auth.user();
  const guard = auth?.guard?.(req?.guard || null, { req, request: req, session: req?.session, res: req?.res });
  return guard?.user ? guard.user() : null;
}

export function createCanMiddleware(access, ability, ...argNames) {
  return async function accessCanMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const subject = resolveRouteArgs(req, argNames)[0] || null;
    const decision = await access.inspect(user, ability, subject, AccessContext.fromRequest(req));
    req.access = { ...(req.access || {}), decision: decision.toJSON() };
    if (decision.allowed) return next();
    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createCanMiddleware;
