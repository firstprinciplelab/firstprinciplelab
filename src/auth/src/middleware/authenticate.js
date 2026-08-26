'use strict';

import {
  AuthenticationException,
  AuthorizationException,
  MfaRequiredException,
  isAuthError,
} from '../errors.js';
import { authId } from '../contracts/authenticatable.js';
import { AuthenticationResult } from '../identity/results/AuthenticationResult.js';
import { AuthenticationStatus } from '../identity/results/AuthenticationStatus.js';

const AUTH_CONTEXT_MIDDLEWARE = Symbol.for('rawnode.auth.context-middleware.v1');
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);

/**
 * Establish the canonical request-owned AuthRequestContext.
 *
 * This middleware never rejects guests. It owns eager credential hydration,
 * request helper attachment, and deterministic response-completion cleanup.
 */
export function createAuthContextMiddleware(authManager, options = {}) {
  assertManager(authManager, 'createAuthContextMiddleware');

  const middleware = async function authContextMiddleware(req, res, next) {
    req.authManager = authManager;

    let context;
    try {
      context = authManager.context(requestContext(req, res), {
        create: true,
        guard: options.guard || null,
        profile: options.profile,
        resolutionTimeoutMs: options.resolutionTimeoutMs,
        maxGuards: options.maxGuards,
      });

      if (!context) return next();
      context.attach(req, res);
      req.authContext = context;

      const eager = options.eager
        ?? authManager.config?.context?.eager
        ?? authManager.profile?.eagerResolution
        ?? 'credentials';
      const requestedGuards = options.guards || options.guard || context.currentGuard;
      const guardNames = Array.isArray(requestedGuards) ? requestedGuards : [requestedGuards];
      const hydratable = [];

      for (const supplied of guardNames) {
        const guardName = supplied || context.defaultGuard;
        const guardConfig = authManager.config?.guards?.[guardName] || {};
        if (guardConfig.driver === 'session' && !context.session && !req?.session) {
          context.setGuest(guardName);
        } else {
          hydratable.push(guardName);
        }
      }

      if (hydratable.length) await context.hydrate({ guards: hydratable, eager });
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
  middleware.id = 'auth.context';
  return middleware;
}

export function isAuthContextMiddleware(value) {
  return !!(value?.[AUTH_CONTEXT_MIDDLEWARE] || value?.authContext === true);
}

/** Authenticate through the first successful guard. Existing user/boolean APIs stay intact. */
export function createAuthMiddleware(authManager, guardNames = null, options = {}) {
  assertManager(authManager, 'createAuthMiddleware');
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);

  return async function authMiddleware(req, res, next) {
    const transport = requestContext(req, res);
    req.authManager = authManager;

    try {
      const context = authManager.context(transport, { create: true, guard: opts.guards[0] });
      context?.attach(req, res);
      const outcome = context
        ? await context.authenticate(opts.guards, opts)
        : await authenticateWithoutContext(authManager, opts.guards, transport, req);

      if (outcome.user) {
        const result = context
          ? await context.result(outcome.guardName)
          : await guardResult(outcome.guard, authManager, transport, outcome.guardName);
        attachAuthentication(req, outcome.guard, outcome.guardName, outcome.user, result);
        return next();
      }

      const result = context
        ? await context.result(outcome.guardName).catch(() => null)
        : await guardResult(outcome.guard, authManager, transport, outcome.guardName).catch(() => null);
      if (result) attachAuthentication(req, outcome.guard, outcome.guardName, null, result);

      if (opts.optional) return next();
      return handleAuthError(req, res, errorFromResult(result, {
        guard: opts.guards.map((guard) => guard || authManager.getDefaultDriver()).join(','),
        redirectTo: opts.redirectTo,
        errors: outcome.errors,
      }), opts);
    } catch (error) {
      if (opts.optional && opts.optionalErrorPolicy === 'guest') return next();
      if (opts.failOnConfigurationError === false && error?.code === 'AUTH_CONFIGURATION_ERROR') return next();
      return handleAuthError(req, res, error, opts);
    }
  };
}

/** Explicit semantic alias for multi-guard first-success authentication. */
export function createAnyGuardMiddleware(authManager, guardNames = null, options = {}) {
  return createAuthMiddleware(authManager, guardNames, { ...options, strategy: 'any' });
}

/**
 * Require every listed guard to authenticate the same subject by default.
 * Useful for endpoints requiring a session plus a service/API credential.
 */
export function createAllGuardsMiddleware(authManager, guardNames, options = {}) {
  assertManager(authManager, 'createAllGuardsMiddleware');
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);
  if (!opts.guards.length || opts.guards.every((guard) => guard == null)) {
    throw new TypeError('createAllGuardsMiddleware() requires at least one explicit guard.');
  }

  return async function allGuardsMiddleware(req, res, next) {
    const context = authManager.context(requestContext(req, res), { create: true, guard: opts.guards[0] });
    context?.attach(req, res);
    const authenticated = [];

    try {
      for (const supplied of opts.guards) {
        const name = supplied || authManager.getDefaultDriver();
        context.shouldUse(name);
        const user = await context.user(name);
        const result = await context.result(name);
        if (!user || !result.authenticated) return handleAuthError(req, res, errorFromResult(result, { guard: name }), opts);
        authenticated.push({ name, user, result, guard: context.guard(name) });
      }

      if (options.requireSameSubject !== false) {
        const ids = new Set(authenticated.map((entry) => String(entry.result.principal?.subjectId ?? authId(entry.user) ?? '')));
        if (ids.size > 1) {
          return handleAuthError(req, res, new AuthorizationException('Authenticated credentials do not represent the same subject.', {
            code: 'AUTH_SUBJECT_CONFLICT',
            details: { guards: authenticated.map((entry) => entry.name) },
          }), opts);
        }
      }

      const selected = authenticated[authenticated.length - 1];
      context.shouldUse(selected.name);
      attachAuthentication(req, selected.guard, selected.name, selected.user, selected.result);
      req.authentications = Object.freeze(authenticated.map((entry) => ({
        guard: entry.name,
        principal: entry.result.principal,
        result: entry.result,
      })));
      return next();
    } catch (error) {
      return handleAuthError(req, res, error, opts);
    }
  };
}

export function createGuestMiddleware(authManager, guardNames = null, options = {}) {
  assertManager(authManager, 'createGuestMiddleware');
  const opts = normalizeAuthMiddlewareOptions(guardNames, options);
  return async function guestMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true, guard: opts.guards[0] });
      context?.attach(req, res);
      const outcome = context
        ? await context.authenticate(opts.guards, { ...opts, failOnConfigurationError: false })
        : await authenticateWithoutContext(authManager, opts.guards, requestContext(req, res), req);
      if (outcome.user) {
        return redirectOrJson(req, res, opts.redirectAuthenticatedTo || '/', 409, {
          message: 'Already authenticated.',
          code: 'AUTH_ALREADY_AUTHENTICATED',
        });
      }
    } catch (error) {
      if (opts.failOnConfigurationError === true) return handleAuthError(req, res, error, opts);
    }
    return next();
  };
}

export function createCanMiddleware(authManager, ability, ...args) {
  assertManager(authManager, 'createCanMiddleware');
  return async function canMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const user = context ? await context.user() : await authManager.user(requestContext(req, res));
      if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), {});
      const resolvedArgs = resolveRouteArgs(req, args);
      const response = typeof authManager.gate()?.inspect === 'function'
        ? await authManager.gate().inspect(ability, user, ...resolvedArgs)
        : null;
      const allowed = response ? response.allowed === true : await authManager.gate().allows(ability, user, ...resolvedArgs);
      if (allowed) {
        req.authorization = response || Object.freeze({ allowed: true, ability });
        return next();
      }
      return handleAuthError(req, res, new AuthorizationException(response?.message || 'This action is unauthorized.', {
        ability,
        code: response?.code || 'AUTH_FORBIDDEN',
        status: response?.status || 403,
        details: { decisionId: response?.decisionId || null },
      }), {});
    } catch (error) {
      return handleAuthError(req, res, error, {});
    }
  };
}

/** Require token/principal abilities. `mode: any` accepts one, default requires all. */
export function createAbilitiesMiddleware(required = [], options = {}) {
  const abilities = normalizeStringList(required);
  const mode = options.mode === 'any' ? 'any' : 'all';
  return async function abilitiesMiddleware(req, res, next) {
    const principal = await currentPrincipal(req);
    const guard = req.auth || null;
    const check = (ability) => {
      if (principal?.can?.(ability)) return true;
      if (typeof guard?.tokenCan === 'function') return !!guard.tokenCan([ability]);
      return false;
    };
    const allowed = mode === 'any' ? abilities.some(check) : abilities.every(check);
    if (allowed) return next();
    return handleAuthError(req, res, new AuthorizationException('Token lacks required abilities.', {
      code: 'AUTH_TOKEN_ABILITIES_MISSING',
      details: { abilities, mode },
    }), options);
  };
}

/** Backwards-compatible MFA middleware, now assurance-aware. */
export function createMfaMiddleware(authManager, options = {}) {
  assertManager(authManager, 'createMfaMiddleware');
  return async function mfaMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const user = context ? await context.user() : await authManager.user(requestContext(req, res));
      if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);

      const principal = context ? await context.principal() : await authManager.principal(requestContext(req, res));
      if (Number(principal?.assurance?.level || 0) >= Number(options.minimumLevel || 2)) return next();
      if (await sessionValue(req.session, options.sessionKey || 'mfa_passed')) return next();

      const enabled = await authManager.mfa().isEnabled(user);
      if (!enabled && options.requireEnrollment !== true) return next();
      return handleAuthError(req, res, new MfaRequiredException('MFA challenge required.', {
        challengeId: options.challengeId || null,
        details: { minimumLevel: Number(options.minimumLevel || 2) },
      }), options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

/** Require a minimum authentication assurance level. */
export function createAssuranceMiddleware(authManager, requirement = 'multi-factor', options = {}) {
  assertManager(authManager, 'createAssuranceMiddleware');
  return async function assuranceMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const principal = context ? await context.principal() : await authManager.principal(requestContext(req, res));
      if (!principal?.authenticated) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      const manager = authManager.identity().assuranceManager;
      const decision = manager.inspect({
        methods: principal.methods,
        level: principal.assurance?.level,
        authenticatedAt: principal.authenticatedAt,
      }, {
        required: requirement,
        allowedMethods: options.allowedMethods,
      });
      req.authAssuranceDecision = decision;
      if (decision.ok) return next();
      return handleAuthError(req, res, new MfaRequiredException('Additional authentication is required.', {
        code: 'AUTH_STEP_UP_REQUIRED',
        reason: decision.challenge?.reason || 'insufficient_assurance',
        details: decision.challenge,
      }), options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

/** Require a verified identity field (email by default). */
export function createVerifiedMiddleware(authManager, options = {}) {
  assertManager(authManager, 'createVerifiedMiddleware');
  const field = options.field || authManager.config?.providers?.users?.verifiedAtField || 'email_verified_at';
  return async function verifiedMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const user = context ? await context.user() : await authManager.user(requestContext(req, res));
      if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      if (user[field]) return next();
      const error = new AuthenticationException(options.message || 'Account verification is required.', {
        code: 'AUTH_ACCOUNT_UNVERIFIED',
        status: options.status || 403,
        reason: 'verification_required',
        redirectTo: options.redirectTo || authManager.config?.emailVerification?.route || '/email/verify',
        details: { challenge: 'email-verification' },
      });
      return handleAuthError(req, res, error, options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

/** Require a recent password confirmation timestamp in the active session. */
export function createPasswordConfirmedMiddleware(authManager, options = {}) {
  assertManager(authManager, 'createPasswordConfirmedMiddleware');
  const key = options.sessionKey || authManager.config?.passwords?.confirmation?.sessionKey || 'auth.password_confirmed_at';
  const maxAgeMs = parseDurationMs(options.maxAgeMs ?? options.maxAge ?? authManager.config?.passwords?.confirmation?.timeout ?? '3h', 10_800_000);
  return async function passwordConfirmedMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      if (!(await context.check())) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      const value = await sessionValue(req.session, key);
      const timestamp = normalizeTimestamp(value);
      if (timestamp && (maxAgeMs <= 0 || Date.now() - timestamp <= maxAgeMs)) return next();
      return handleAuthError(req, res, new AuthenticationException('Password confirmation is required.', {
        code: 'AUTH_PASSWORD_CONFIRMATION_REQUIRED',
        status: 423,
        reason: 'password_confirmation_required',
        redirectTo: options.redirectTo || '/password/confirm',
        details: { maxAgeMs },
      }), options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

/** Re-evaluate the account lifecycle policy for an authenticated request. */
export function createAccountActiveMiddleware(authManager, options = {}) {
  assertManager(authManager, 'createAccountActiveMiddleware');
  return async function accountActiveMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const user = await context.user();
      if (!user) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      const decision = await authManager.identity().accountPolicy.evaluate(user, context.transportContext());
      req.accountEligibility = decision;
      if (decision.allowed) return next();
      const result = AuthenticationResult.failure(decision.status, {
        reason: decision.reason,
        challenge: decision.challenge,
        guard: context.currentGuard,
        metadata: decision.metadata,
      });
      return handleAuthError(req, res, errorFromResult(result), options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

/** Restrict access to one or more personal-access-token types. */
export function createTokenTypeMiddleware(types, options = {}) {
  const allowed = new Set(normalizeStringList(types));
  return async function tokenTypeMiddleware(req, res, next) {
    const principal = await currentPrincipal(req);
    if (!principal?.authenticated) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
    const type = principal.metadata?.tokenType || req.auth?.currentAccessToken?.type || null;
    if (type && allowed.has(String(type))) return next();
    return handleAuthError(req, res, new AuthorizationException('The presented token type is not allowed.', {
      code: 'AUTH_TOKEN_TYPE_DENIED',
      details: { allowed: [...allowed], actual: type },
    }), options);
  };
}

/** Enforce tenant resolution and principal-to-request tenant consistency. */
export function createTenantMiddleware(authManager, options = {}) {
  assertManager(authManager, 'createTenantMiddleware');
  return async function tenantMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const principal = await context.principal();
      if (!principal?.authenticated) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      const requested = context.tenantId ?? req.params?.[options.param || 'tenantId'] ?? null;
      if (requested == null && options.required !== false) {
        return handleAuthError(req, res, new AuthorizationException('A tenant context is required.', { code: 'AUTH_TENANT_REQUIRED' }), options);
      }
      if (principal.tenantId != null && requested != null && String(principal.tenantId) !== String(requested)) {
        return handleAuthError(req, res, new AuthorizationException('The authenticated identity does not belong to this tenant.', {
          code: 'AUTH_TENANT_MISMATCH',
          details: { tenantId: String(requested) },
        }), options);
      }
      return next();
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

/** Ask RawNode Security for an adaptive access decision. */
export function createRiskMiddleware(authManager, threshold = null, options = {}) {
  assertManager(authManager, 'createRiskMiddleware');
  return async function riskMiddleware(req, res, next) {
    try {
      const context = authManager.context(requestContext(req, res), { create: true });
      context?.attach(req, res);
      const principal = await context.principal();
      if (!principal?.authenticated) return handleAuthError(req, res, new AuthenticationException('Unauthenticated.'), options);
      const decision = await authManager.identity().security.assess(options.operation || 'request.access', context.transportContext(), {
        principal: principal.toJSON({ includeUser: false }),
        route: req.route?.name || req.url || null,
        method: req.method || null,
      });
      req.authRiskDecision = decision;
      const maximum = threshold == null ? null : Number(threshold);
      if (decision.allowed && (maximum == null || decision.riskScore == null || Number(decision.riskScore) < maximum)) return next();
      if (decision.challenge) {
        return handleAuthError(req, res, new MfaRequiredException('Additional authentication is required by security policy.', {
          code: 'AUTH_STEP_UP_REQUIRED',
          reason: decision.reason,
          details: { riskScore: decision.riskScore, decisionId: decision.decisionId, obligations: decision.obligations },
        }), options);
      }
      return handleAuthError(req, res, new AuthorizationException('Request denied by security policy.', {
        code: 'AUTH_RISK_DENIED',
        reason: decision.reason,
        details: { riskScore: decision.riskScore, decisionId: decision.decisionId },
      }), options);
    } catch (error) {
      return handleAuthError(req, res, error, options);
    }
  };
}

export function handleAuthError(req, res, err, options = {}) {
  const status = Number(err?.status || err?.statusCode || 401);
  const headers = err?.headers || {};
  const wantsJson = wantsJsonResponse(req) || options.json === true;

  for (const [key, value] of Object.entries(headers)) res?.setHeader?.(key, value);

  if (!wantsJson && err?.redirectTo && options.redirect !== false) {
    return redirectResponse(res, err.redirectTo);
  }
  if (!wantsJson && status === 401 && options.redirect !== false) {
    return redirectResponse(res, err?.redirectTo || options.redirectTo || '/login');
  }

  const body = isAuthError(err)
    ? err.toJSON()
    : err instanceof AuthenticationResult
      ? err.toJSON()
      : { error: 'AuthError', code: 'AUTH_ERROR', message: err?.message || 'Auth error.', status };
  if (status === 401 && !res?.getHeader?.('WWW-Authenticate')) {
    res?.setHeader?.('WWW-Authenticate', 'Bearer realm="rawnode"');
  }
  if (status === 429 && err?.retryAfterMs > 0 && !res?.getHeader?.('Retry-After')) {
    res?.setHeader?.('Retry-After', String(Math.max(1, Math.ceil(err.retryAfterMs / 1_000))));
  }

  if (typeof res?.status === 'function' && typeof res?.json === 'function') return res.status(status).json(body);
  if (res) res.statusCode = status;
  res?.setHeader?.('Content-Type', 'application/json; charset=utf-8');
  return res?.end?.(JSON.stringify(body));
}

function normalizeAuthMiddlewareOptions(guardNames, options) {
  const guards = guardNames == null
    ? [null]
    : (Array.isArray(guardNames) ? guardNames : String(guardNames).split(/[|,]/))
        .map((guard) => guard == null || String(guard).trim() === '' ? null : String(guard).trim());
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
    signal: req?.signal || null,
    requestId: req?.id || req?.requestId || null,
    correlationId: req?.correlationId || null,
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

async function guardResult(guard, authManager, transport, guardName) {
  if (typeof guard?.result === 'function') return await guard.result();
  return await authManager.identity().resultFromGuard(guard, transport, { guard: guardName });
}

function attachAuthentication(req, guard, guardName, user, result) {
  req.auth = guard || req.auth || null;
  req.guard = guardName || req.guard || null;
  req.user = user || null;
  req.principal = result?.principal || null;
  req.authenticationResult = result || null;
}

async function currentPrincipal(req) {
  if (req?.principal) return req.principal;
  if (typeof req?.authContext?.principal === 'function') return await req.authContext.principal();
  if (typeof req?.auth?.principal === 'function') return await req.auth.principal();
  return null;
}

function errorFromResult(result, options = {}) {
  if (!result) {
    return new AuthenticationException('Unauthenticated.', {
      guard: options.guard,
      redirectTo: options.redirectTo,
      details: options.errors?.length ? { errors: options.errors.map((error) => error?.message || String(error)) } : null,
    });
  }
  const common = {
    code: result.code,
    status: result.statusCode,
    guard: result.guard || options.guard || null,
    reason: result.reason,
    redirectTo: options.redirectTo,
    details: {
      decisionId: result.decisionId,
      challenge: result.challenge,
      attemptedGuards: result.attemptedGuards,
      ...(result.retryAfterMs > 0 ? { retryAfterMs: result.retryAfterMs } : {}),
    },
  };
  if (result.status === AuthenticationStatus.MFA_REQUIRED || result.status === AuthenticationStatus.STEP_UP_REQUIRED) {
    return new MfaRequiredException(result.message, common);
  }
  if ([AuthenticationStatus.ACCOUNT_DISABLED, AuthenticationStatus.ACCOUNT_LOCKED, AuthenticationStatus.ACCOUNT_SUSPENDED, AuthenticationStatus.ACCOUNT_DELETED, AuthenticationStatus.TENANT_DENIED, AuthenticationStatus.RISK_DENIED].includes(result.status)) {
    return new AuthorizationException(result.message, common);
  }
  const error = new AuthenticationException(result.message, common);
  error.retryAfterMs = result.retryAfterMs;
  return error;
}

function installContextCleanup(req, res, context) {
  if (!context || context.__cleanupInstalled) return;
  try { context.__cleanupInstalled = true; } catch {}
  const raw = res?.raw || res;
  if (!raw?.once) return;
  const close = () => context.close(raw.writableFinished ? 'response-finished' : 'response-closed');
  const once = typeof raw.prependOnceListener === 'function' ? raw.prependOnceListener.bind(raw) : raw.once.bind(raw);
  once('finish', close);
  once('close', close);
}

async function sessionValue(session, key) {
  if (typeof session?.get === 'function') return await session.get(key);
  return session?.[key];
}

function wantsJsonResponse(req) {
  const accept = String(req?.headers?.accept || '');
  return accept.includes('application/json')
    || req?.headers?.['x-requested-with'] === 'XMLHttpRequest'
    || req?.headers?.['x-rawnode-json'] === '1'
    || req?.expectsJson?.() === true;
}

function redirectOrJson(req, res, to, status, body) {
  if (wantsJsonResponse(req)) {
    if (typeof res?.status === 'function' && typeof res?.json === 'function') return res.status(status).json(body);
    if (res) res.statusCode = status;
    res?.setHeader?.('Content-Type', 'application/json; charset=utf-8');
    return res?.end?.(JSON.stringify(body));
  }
  return redirectResponse(res, to);
}

function redirectResponse(res, to) {
  if (typeof res?.redirect === 'function') return res.redirect(to);
  res?.writeHead?.(302, { Location: to });
  return res?.end?.();
}

function resolveRouteArgs(req, args) {
  return args.map((arg) => {
    if (typeof arg !== 'string') return arg;
    if (arg.startsWith(':')) return req.params?.[arg.slice(1)];
    if (req.params && Object.prototype.hasOwnProperty.call(req.params, arg)) return req.params[arg];
    return arg;
  });
}

function normalizeStringList(value) {
  if (Array.isArray(value)) return [...new Set(value.flatMap((entry) => normalizeStringList(entry)))];
  return [...new Set(String(value ?? '').split(/[|,]/).map((entry) => entry.trim()).filter(Boolean))];
}

function parseDurationMs(value, fallback) {
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value));
  const match = String(value || '').trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i);
  if (!match) return fallback;
  const multiplier = match[2]?.toLowerCase() === 'd' ? 86_400_000
    : match[2]?.toLowerCase() === 'h' ? 3_600_000
      : match[2]?.toLowerCase() === 'm' ? 60_000
        : match[2]?.toLowerCase() === 's' ? 1_000 : 1;
  return Math.max(0, Math.trunc(Number(match[1]) * multiplier));
}

function normalizeTimestamp(value) {
  if (value instanceof Date) return value.getTime();
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return number < 10_000_000_000 ? number * 1_000 : number;
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
}

function assertManager(authManager, caller) {
  if (!authManager || typeof authManager.context !== 'function') throw new TypeError(`${caller}() requires an AuthManager.`);
}

export const AUTH_SAFE_METHODS = SAFE_METHODS;
