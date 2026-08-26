'use strict';

import {
  AuthenticationException,
  AuthorizationException,
  isAuthError,
} from '../errors.js';

const AUTH_CONTEXT_MIDDLEWARE = Symbol.for('rawnode.auth.context-middleware.v1');

export function createAuthContextMiddleware(authManager, options = {}) {
  if (!authManager || typeof authManager.context !== 'function') {
    throw new TypeError('createAuthContextMiddleware() requires an AuthManager.');
  }

  const middleware = async function authContextMiddleware(req, res, next) {
    req.authManager = authManager;

    let context;
    try {
      context = authManager.context(requestContext(req, res), {
        create: true,
        guard: options.guard || null,
        profile: options.profile,
        resolutionTimeoutMs: options.resolutionTimeoutMs,
      });

      if (!context) return next();
      context.attach(req, res);
      req.authContext = context;

      const eager = options.eager ?? authManager.config?.context?.eager ?? authManager.profile?.eagerResolution ?? 'credentials';
      const requestedGuards = options.guards || options.guard || context.currentGuard;
      const guardNames = Array.isArray(requestedGuards) ? requestedGuards : [requestedGuards];
      const deferred = [];
      const hydratable = [];
      for (const supplied of guardNames) {
        const guardName = supplied || context.defaultGuard;
        const guardConfig = authManager.config?.guards?.[guardName] || {};
        if (guardConfig.driver === 'session' && !context.session && !req?.session) deferred.push(guardName);
        else hydratable.push(guardName);
      }
      for (const guardName of deferred) context.setGuest(guardName);
      if (hydratable.length) {
        await context.hydrate({
          guards: hydratable,
          eager,
        });
      }

      installContextCleanup(req, res, context);
      return next();
    } catch (error) {
      const policy = options.errorPolicy
        || authManager.config?.context?.errorPolicy
        || authManager.profile?.resolutionErrorPolicy
        || 'propagate';
      if (policy === 'guest' || policy === 'isolate') {
        try { context?.setGuest?.(context.currentGuard); } catch {}
        return next();
      }
      return next(error);
    }
  };

  middleware[AUTH_CONTEXT_MIDDLEWARE] = true;
  middleware.authContext = true;
  return middleware;
}

export function isAuthContextMiddleware(value) {
  return !!(value?.[AUTH_CONTEXT_MIDDLEWARE] || value?.authContext === true);
}

export function createAuthMiddleware(authManager, guardNames = null, options = {}) {
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);

  return async function authMiddleware(req, res, next) {
    const transport = requestContext(req, res);
    req.authManager = authManager;

    try {
      const context = authManager.context(transport, { create: true, guard: opts.guards[0] });
      context?.attach(req, res);
      const result = context
        ? await context.authenticate(opts.guards, opts)
        : await authenticateWithoutContext(authManager, opts.guards, transport, req);

      if (result.user) {
        req.auth = result.guard;
        req.user = result.user;
        req.guard = result.guardName;
        return next();
      }

      if (opts.optional) return next();

      return handleAuthError(req, res, new AuthenticationException('Unauthenticated.', {
        guard: opts.guards.map((guard) => guard || authManager.getDefaultDriver()).join(','),
        redirectTo: opts.redirectTo,
        details: result.errors?.length ? { errors: result.errors.map((error) => error.message) } : null,
      }), opts);
    } catch (error) {
      if (opts.optional && opts.optionalErrorPolicy === 'guest') return next();
      if (opts.failOnConfigurationError === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return next();
      return handleAuthError(req, res, error, opts);
    }
  };
}

export function createGuestMiddleware(authManager, guardNames = null, options = {}) {
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);
  return async function guestMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true, guard: opts.guards[0] });
      context?.attach(req, res);
      const result = context
        ? await context.authenticate(opts.guards, { ...opts, failOnConfigurationError: false })
        : await authenticateWithoutContext(authManager, opts.guards, requestContext(req, res), req);
      if (result.user) {
        return redirectOrJson(
          req,
          res,
          opts.redirectAuthenticatedTo || '/',
          409,
          { message: 'Already authenticated.' },
        );
      }
    } catch (error) {
      if (opts.failOnConfigurationError === true) return handleAuthError(req, res, error, opts);
    }
    return next();
  };
}

export function createCanMiddleware(authManager, ability, ...args) {
  return async function canMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      const user = context ? await context.user() : await authManager.user(requestContext(req, res));
      if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), {});
      const allowed = await authManager.gate().allows(ability, user, ...resolveRouteArgs(req, args));
      if (allowed) return next();
      return handleAuthError(req, res, new AuthorizationException('This action is unauthorized.', { ability }), {});
    } catch (error) {
      return handleAuthError(req, res, error, {});
    }
  };
}

export function createAbilitiesMiddleware(required = []) {
  const abilities = Array.isArray(required)
    ? required
    : String(required).split(',').map((value) => value.trim()).filter(Boolean);
  return async function abilitiesMiddleware(req, res, next) {
    if (!req.auth || typeof req.auth.tokenCan !== 'function') {
      return handleAuthError(req, res, new AuthorizationException('Token abilities are not available.'), {});
    }
    if (req.auth.tokenCan(abilities)) return next();
    return handleAuthError(req, res, new AuthorizationException('Token lacks required abilities.', {
      details: { abilities },
    }), {});
  };
}

export function createMfaMiddleware(authManager, options = {}) {
  return async function mfaMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      const user = context ? await context.user() : await authManager.user(requestContext(req, res));
      if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      if (!(await authManager.mfa().isEnabled(user))) return next();
      if (await sessionValue(req.session, 'mfa_passed')) return next();
      return handleAuthError(req, res, new AuthenticationException('MFA challenge required.', {
        code: 'AUTH_MFA_REQUIRED',
        status: 423,
      }), options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

export function handleAuthError(req, res, err, options = {}) {
  const status = err?.status || 401;
  const headers = err?.headers || {};
  const wantsJson = wantsJsonResponse(req) || options.json === true;

  for (const [key, value] of Object.entries(headers)) res.setHeader?.(key, value);

  if (!wantsJson && status === 401) {
    const to = err?.redirectTo || options.redirectTo || '/login';
    if (typeof res.redirect === 'function') return res.redirect(to);
    res.writeHead?.(302, { Location: to });
    return res.end?.();
  }

  const body = isAuthError(err)
    ? err.toJSON()
    : { error: 'AuthError', code: 'AUTH_ERROR', message: err?.message || 'Auth error.', status };
  if (status === 401 && !res.getHeader?.('WWW-Authenticate')) {
    res.setHeader?.('WWW-Authenticate', 'Bearer realm="rawnode"');
  }

  if (typeof res.status === 'function' && typeof res.json === 'function') return res.status(status).json(body);
  res.statusCode = status;
  res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
  return res.end?.(JSON.stringify(body));
}

function normalizeAuthMiddlewareOptions(guardNames, options) {
  const guards = guardNames == null
    ? [null]
    : (Array.isArray(guardNames) ? guardNames : String(guardNames).split(','))
        .map((guard) => guard === '' ? null : guard);
  return {
    guards,
    optional: false,
    optionalErrorPolicy: 'propagate',
    redirectTo: '/login',
    ...options,
  };
}

function requestContext(req, res) {
  return {
    req,
    request: req,
    res,
    response: res,
    session: req?.session || null,
    tenantId: req?.tenantId ?? req?.tenant_id ?? req?.tenant?.id ?? null,
    teamId: req?.teamId ?? req?.team_id ?? req?.team?.id ?? null,
  };
}

async function authenticateWithoutContext(authManager, guards, context, req) {
  const errors = [];
  for (const supplied of guards) {
    const guardName = supplied || authManager.getDefaultDriver();
    try {
      const guard = authManager.resolve(guardName, context);
      guard.setGate?.(authManager.gate());
      req.auth = guard;
      const user = await guard.user();
      if (user) return { user, guard, guardName, errors };
    } catch (error) {
      errors.push(error);
    }
  }
  return { user: null, guard: req.auth || null, guardName: guards[0] || authManager.getDefaultDriver(), errors };
}

function installContextCleanup(req, res, context) {
  if (!context || context.__cleanupInstalled) return;
  try { context.__cleanupInstalled = true; } catch {}
  const raw = res?.raw || res;
  if (!raw?.once) return;
  const close = () => context.close(raw.writableFinished ? 'response-finished' : 'response-closed');
  const once = typeof raw.prependOnceListener === 'function'
    ? raw.prependOnceListener.bind(raw)
    : raw.once.bind(raw);
  once('finish', close);
  once('close', close);
}

async function sessionValue(session, key) {
  if (typeof session?.get === 'function') return await session.get(key);
  return session?.[key];
}

function wantsJsonResponse(req) {
  const accept = req?.headers?.accept || '';
  return accept.includes('application/json')
    || req?.headers?.['x-requested-with'] === 'XMLHttpRequest'
    || req?.headers?.['x-rawnode-json'] === '1';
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
