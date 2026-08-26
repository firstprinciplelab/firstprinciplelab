'use strict';

import { AuthManager } from './auth-manager.js';
import { AuthCrypto } from './crypto.js';
import { Gate } from './gate.js';
import { AuthMetrics } from './metrics.js';
import { AuthAudit } from './audit.js';
import { RateLimiter } from './limiter.js';
import { createAuthMiddleware, createGuestMiddleware, createCanMiddleware, createAbilitiesMiddleware, createMfaMiddleware } from './middleware/authenticate.js';

function safeResolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }
function safeConfig(config, key, fallback) { try { const v = config?.get?.(key); return v === undefined ? fallback : v; } catch { return fallback; } }

export class AuthServiceProvider {
  static dependencies = ['app'];
  static priority = 8;

  constructor(app) { this.app = app; }

  register() {
    const app = this.app;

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
    }));

    app.singleton?.('auth.manager', () => app.resolve('auth'));
    app.singleton?.('gate', () => app.resolve('auth').gate());

    app.singleton?.('middleware.auth', () => createAuthMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.guest', () => createGuestMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.mfa', () => createMfaMiddleware(app.resolve('auth')));
    app.singleton?.('middleware.can', () => (ability, ...args) => createCanMiddleware(app.resolve('auth'), ability, ...args));
    app.singleton?.('middleware.abilities', () => (abilities) => createAbilitiesMiddleware(abilities));

    app.singleton?.('command.auth.doctor', () => new AuthDoctorCommand(app));
  }

  async boot() {
    const auth = safeResolve(this.app, 'auth');
    const diagnostics = auth?.diagnose?.();
    const logger = safeResolve(this.app, 'logger', console);
    if (diagnostics?.errors?.length) logger.warn?.('[auth] configuration errors', diagnostics.errors);
    if (diagnostics?.warnings?.length) logger.warn?.('[auth] configuration warnings', diagnostics.warnings);

    registerRouterAliases(this.app);
    await safeResolve(this.app, 'events')?.dispatch?.('auth:ready', { guards: Object.keys(resolveAuthConfig(this.app).guards || {}) });
  }
}

export default AuthServiceProvider;

export class AuthDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'auth:doctor'; this.description = 'Diagnose RawNode Auth configuration.'; }
  async handle() {
    const auth = this.app.resolve('auth');
    const result = await auth.health();
    const output = JSON.stringify(result, null, 2);
    console.log(output);
    return result.ok ? 0 : 1;
  }
}

function resolveAuthConfig(app) {
  const config = safeResolve(app, 'config');
  return safeConfig(config, 'auth', null) || safeConfig(config, 'services.auth', null) || app?.config?.auth || defaultAuthConfig();
}

function defaultAuthConfig() {
  return {
    defaults: { guard: 'web', provider: 'users' },
    guards: {
      web: { driver: 'session', provider: 'users' },
      api: { driver: 'token', provider: 'users' },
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

  const alias = router.aliasMiddleware || router.middlewareAlias || router.alias || router.middleware;
  if (typeof alias !== 'function') return;

  try {
    alias.call(router, 'auth', (guards = null) => createAuthMiddleware(auth, guards));
    alias.call(router, 'guest', (guards = null) => createGuestMiddleware(auth, guards));
    alias.call(router, 'mfa', () => createMfaMiddleware(auth));
    alias.call(router, 'can', (ability, ...args) => createCanMiddleware(auth, ability, ...args));
    alias.call(router, 'abilities', (abilities) => createAbilitiesMiddleware(abilities));
  } catch {}
}
