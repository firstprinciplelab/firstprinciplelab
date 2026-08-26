'use strict';

import { AuthenticationException, AuthorizationException, isAuthError } from '../errors.js';

export function createAuthMiddleware(authManager, guardNames = null, options = {}) {
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);

  return async function authMiddleware(req, res, next) {
    const context = { session: req.session, req, request: req, res, response: res };
    req.authManager = authManager;

    const errors = [];
    for (const guardName of opts.guards) {
      try {
        const guard = authManager.guard(guardName, context);
        req.auth = guard;
        if (await guard.check()) {
          req.user = await guard.user();
          req.guard = guardName;
          return next();
        }
      } catch (err) {
        errors.push(err);
        if (opts.failOnConfigurationError !== false) return handleAuthError(req, res, err, opts);
      }
    }

    if (opts.optional) return next();

    return handleAuthError(req, res, new AuthenticationException('Unauthenticated.', {
      guard: opts.guards.join(','),
      redirectTo: opts.redirectTo,
      details: errors.length ? { errors: errors.map((e) => e.message) } : null,
    }), opts);
  };
}

export function createGuestMiddleware(authManager, guardNames = null, options = {}) {
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);
  return async function guestMiddleware(req, res, next) {
    const context = { session: req.session, req, request: req, res, response: res };
    for (const guardName of opts.guards) {
      try {
        const guard = authManager.guard(guardName, context);
        if (await guard.check()) return redirectOrJson(req, res, opts.redirectAuthenticatedTo || '/', 409, { message: 'Already authenticated.' });
      } catch {}
    }
    return next();
  };
}

export function createCanMiddleware(authManager, ability, ...args) {
  return async function canMiddleware(req, res, next) {
    const guard = req.auth || authManager.guard(null, { req, request: req, session: req.session, res, response: res });
    const user = await guard.user();
    const allowed = await authManager.gate().allows(ability, user, ...resolveRouteArgs(req, args));
    if (allowed) return next();
    return handleAuthError(req, res, new AuthorizationException('This action is unauthorized.', { ability }), {});
  };
}

export function createAbilitiesMiddleware(required = []) {
  const abilities = Array.isArray(required) ? required : String(required).split(',').map((x) => x.trim()).filter(Boolean);
  return async function abilitiesMiddleware(req, res, next) {
    if (!req.auth || typeof req.auth.tokenCan !== 'function') return handleAuthError(req, res, new AuthorizationException('Token abilities are not available.'), {});
    if (req.auth.tokenCan(abilities)) return next();
    return handleAuthError(req, res, new AuthorizationException('Token lacks required abilities.', { details: { abilities } }), {});
  };
}

export function createMfaMiddleware(authManager, options = {}) {
  return async function mfaMiddleware(req, res, next) {
    const guard = req.auth || authManager.guard(null, { req, request: req, session: req.session, res, response: res });
    const user = await guard.user();
    if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
    if (!(await authManager.mfa().isEnabled(user))) return next();
    if (req.session?.get?.('mfa_passed') || req.session?.mfa_passed) return next();
    return handleAuthError(req, res, new AuthenticationException('MFA challenge required.', { code: 'AUTH_MFA_REQUIRED', status: 423 }), options);
  };
}

export function handleAuthError(req, res, err, options = {}) {
  const status = err?.status || 401;
  const headers = err?.headers || {};
  const wantsJson = wantsJsonResponse(req) || options.json === true;

  for (const [k, v] of Object.entries(headers)) res.setHeader?.(k, v);

  if (!wantsJson && status === 401) {
    const to = err?.redirectTo || options.redirectTo || '/login';
    if (typeof res.redirect === 'function') return res.redirect(to);
    res.writeHead?.(302, { Location: to });
    return res.end?.();
  }

  const body = isAuthError(err) ? err.toJSON() : { error: 'AuthError', code: 'AUTH_ERROR', message: err?.message || 'Auth error.', status };
  if (status === 401 && !res.getHeader?.('WWW-Authenticate')) res.setHeader?.('WWW-Authenticate', 'Bearer realm="rawnode"');

  if (typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(body);
  res.statusCode = status;
  res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
  return res.end?.(JSON.stringify(body));
}

function normalizeAuthMiddlewareOptions(guardNames, options) {
  const guards = guardNames == null
    ? [null]
    : (Array.isArray(guardNames) ? guardNames : String(guardNames).split(',')).map((g) => g === '' ? null : g);
  return { guards, optional: false, redirectTo: '/login', ...options };
}

function wantsJsonResponse(req) {
  const accept = req?.headers?.accept || '';
  return accept.includes('application/json') || req?.headers?.['x-requested-with'] === 'XMLHttpRequest' || req?.headers?.['x-rawnode-json'] === '1';
}

function redirectOrJson(req, res, to, status, body) {
  if (wantsJsonResponse(req)) {
    if (typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(body);
    res.statusCode = status;
    res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
    return res.end?.(JSON.stringify(body));
  }
  if (typeof res.redirect === 'function') return res.redirect(to);
  res.writeHead?.(302, { Location: to });
  return res.end?.();
}

function resolveRouteArgs(req, args) {
  return args.map((arg) => {
    if (typeof arg !== 'string') return arg;
    if (arg.startsWith(':')) return req.params?.[arg.slice(1)];
    if (req.params && Object.prototype.hasOwnProperty.call(req.params, arg)) return req.params[arg];
    return arg;
  });
}
