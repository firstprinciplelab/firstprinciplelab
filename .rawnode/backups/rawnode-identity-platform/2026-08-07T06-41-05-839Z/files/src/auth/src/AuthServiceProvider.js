'use strict';

import { AuthManager } from './auth-manager.js';
import { AuthRequestContext } from './context/AuthRequestContext.js';
import { AuthCrypto } from './crypto.js';
import { Gate } from './gate.js';
import { AuthMetrics } from './metrics.js';
import { AuthAudit } from './audit.js';
import { RateLimiter } from './limiter.js';
import {
  createAuthContextMiddleware,
  createAuthMiddleware,
  createGuestMiddleware,
  createCanMiddleware,
  createAbilitiesMiddleware,
  createMfaMiddleware,
} from './middleware/authenticate.js';

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? fallback; }
  catch { return fallback; }
}
function safeConfig(config, key, fallback) {
  try { const value = config?.get?.(key); return value === undefined ? fallback : value; }
  catch { return fallback; }
}
function bindRequest(app, key, factory) {
  if (typeof app?.container?.requestScope === 'function') return app.container.requestScope(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, 'request');
}
function tag(app, key, ...tags) {
  try { app?.container?.tag?.(key, ...tags); }
  catch {}
}

export class AuthServiceProvider {
  static dependencies = ['app'];
  static priority = 8;

  constructor(app) { this.app = app; }

  register() {
    const app = this.app;

    app.singleton?.('auth.config', () => resolveAuthConfig(app));
    app.singleton?.('auth.hasher', () => new AuthCrypto(resolveAuthConfig(app).hashing || {}));
    app.singleton?.('auth.gate', () => new Gate({ events: safeResolve(app, 'events'), logger: safeResolve(app, 'logger', console) }));
    app.singleton?.('auth.metrics', () => new AuthMetrics(resolveAuthConfig(app).metrics || {}));
    app.singleton?.('auth.audit', () => new AuthAudit({ events: safeResolve(app, 'events'), logger: safeResolve(app, 'logger', console), enabled: resolveAuthConfig(app).audit?.enabled !== false }));
    app.singleton?.('auth.limiter', () => new RateLimiter(resolveAuthConfig(app).limiter || {}));

    app.singleton?.('auth', () => new AuthManager(resolveAuthConfig(app), {
      app,
      hasher: app.resolve('auth.hasher'),
      gate: app.resolve('auth.gate'),
      metrics: app.resolve('auth.metrics'),
      audit: app.resolve('auth.audit'),
      limiter: app.resolve('auth.limiter'),
      db: () => safeResolve(app, 'db') || safeResolve(app, 'database') || safeResolve(app, 'rawmongo'),
      jwt: () => safeResolve(app, 'jwt'),
      cache: () => safeResolve(app, 'cache'),
      events: () => safeResolve(app, 'events'),
      logger: () => safeResolve(app, 'logger', console),
      appKey: process.env.APP_KEY || process.env.RAWNODE_APP_KEY,
      contextResolver: (context = {}) => context.req?.authContext || safeResolve(app, 'auth.context', null),
    }));

    app.singleton?.('auth.manager', () => app.resolve('auth'));
    app.singleton?.('gate', () => app.resolve('auth').gate());

    bindRequest(app, 'auth.context', (container) => {
      const req = safeResolve(container, 'request', null);
      const res = safeResolve(container, 'response', null);
      if (req?.authContext) return req.authContext;
      const config = resolveAuthConfig(app);
      return new AuthRequestContext(app.resolve('auth'), { req, res, session: req?.session || null }, {
        profile: config.profile,
        guard: config.defaults?.guard,
        maxGuards: config.context?.maxGuards,
        resolutionTimeoutMs: config.context?.resolutionTimeoutMs,
      });
    });
    bindRequest(app, 'auth.guard', (container) => safeResolve(container, 'auth.context', null)?.guard() || null);
    bindRequest(app, 'auth.user', async (container) => safeResolve(container, 'auth.context', null)?.user() || null);
    bindRequest(app, 'auth.id', async (container) => safeResolve(container, 'auth.context', null)?.id() || null);
    bindRequest(app, 'auth.snapshot', async (container) => safeResolve(container, 'auth.context', null)?.snapshot() || null);

    app.singleton?.('middleware.auth.context', () => createAuthContextMiddleware(app.resolve('auth'), resolveAuthConfig(app).context || {}));
    app.singleton?.('middleware.auth', () => createAuthMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.guest', () => createGuestMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.mfa', () => createMfaMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.can', () => (ability, ...args) => createCanMiddleware(app.resolve('auth'), ability, ...args));
    app.singleton?.('middleware.abilities', () => (abilities) => createAbilitiesMiddleware(abilities));

    app.singleton?.('command.auth.doctor', () => new AuthDoctorCommand(app));
    tag(app, 'command.auth.doctor', 'console.command', 'command', 'auth.command');
  }

  async boot() {
    const auth = safeResolve(this.app, 'auth');
    const diagnostics = auth?.diagnose?.();
    const logger = safeResolve(this.app, 'logger', console);
    if (diagnostics?.errors?.length) logger.warn?.('[auth] configuration errors', diagnostics.errors);
    if (diagnostics?.warnings?.length) logger.warn?.('[auth] configuration warnings', diagnostics.warnings);

    registerRouterAliases(this.app);
    registerGlobalAuthContext(this.app);
    await safeResolve(this.app, 'events')?.dispatch?.('auth:ready', {
      profile: auth?.profile?.name || null,
      guards: Object.keys(resolveAuthConfig(this.app).guards || {}),
      requestContext: true,
    });
  }
}

export default AuthServiceProvider;

export class AuthDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'auth:doctor'; this.description = 'Diagnose RawNode Auth configuration.'; }
  async handle() {
    const auth = this.app.resolve('auth');
    const result = await auth.health();
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

function resolveAuthConfig(app) {
  const config = safeResolve(app, 'config');
  return safeConfig(config, 'auth', null) || safeConfig(config, 'services.auth', null) || app?.config?.auth || defaultAuthConfig();
}

function defaultAuthConfig() {
  return {
    profile: process.env.AUTH_PROFILE || 'enterprise',
    defaults: { guard: 'web', provider: 'users' },
    context: { enabled: true, global: true, eager: 'credentials', errorPolicy: 'propagate', maxGuards: 12, resolutionTimeoutMs: 7_500 },
    guards: {
      web: { driver: 'session', provider: 'users', clearInvalidSessionIdentity: true },
      api: { driver: 'token', provider: 'users', allowQueryToken: false },
      jwt: { driver: 'jwt', provider: 'users', lookupUser: false },
    },
    providers: { users: { driver: 'memory', users: [] } },
    hashing: { tokenHash: 'hmac-sha256' },
  };
}

function registerRouterAliases(app) {
  const router = safeResolve(app, 'router');
  const auth = safeResolve(app, 'auth');
  if (!router || !auth) return;

  const map = {
    'auth.context': createAuthContextMiddleware(auth, resolveAuthConfig(app).context || {}),
    auth: createAuthMiddleware(auth),
    guest: createGuestMiddleware(auth),
    mfa: createMfaMiddleware(auth),
  };

  if (typeof router.aliases === 'function') router.aliases(map);
  else if (typeof router.setMiddlewareMap === 'function') router.setMiddlewareMap({ ...(router.middlewareMap || {}), ...map });
  else router.middlewareMap = { ...(router.middlewareMap || {}), ...map };
}

function registerGlobalAuthContext(app) {
  const config = resolveAuthConfig(app);
  if (config.context?.enabled === false || config.context?.global === false) return false;
  const kernel = safeResolve(app, 'Kernel') || safeResolve(app, 'kernel') || safeResolve(app, 'http.kernel');
  if (!kernel || typeof kernel.useAfterSession !== 'function') return false;
  kernel.useAfterSession(safeResolve(app, 'middleware.auth.context') || createAuthContextMiddleware(app.resolve('auth'), config.context), { id: 'auth.context' });
  return true;
}
