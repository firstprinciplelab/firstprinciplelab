'use strict';

import defaultConfig from '../../../config/middleware.js';
import {
  AcceptJsonMiddleware,
  AuditMiddleware,
  CacheControlMiddleware,
  ConcurrencyMiddleware,
  FeatureMiddleware,
  IdempotencyMiddleware,
  LocaleMiddleware,
  MaintenanceMiddleware,
  MemoryIdempotencyStore,
  MiddlewareContextManager,
  MiddlewareRegistry,
  NoStoreMiddleware,
  RequestContextMiddleware,
  RequireJsonMiddleware,
  SignedRequestMiddleware,
  TenantMiddleware,
  TimeoutMiddleware,
  markMiddlewareFactory,
  parseDuration,
  parseInteger,
} from '../../routes/http/middleware/foundation/index.js';
import MiddlewareListCommand from '../../routes/console/MiddlewareListCommand.js';
import MiddlewareDoctorCommand from '../../routes/console/MiddlewareDoctorCommand.js';
import MiddlewareGroupCommand from '../../routes/console/MiddlewareGroupCommand.js';

const COMMAND_TAG = 'console.command';

export class MiddlewareServiceProvider {
  static providerId = 'rawnode.middleware.foundation';
  static version = '1.0.1-enterprise';
  static dependencies = ['app'];

  /*
   * This provider compiles the canonical middleware catalog before application
   * route files are imported. It intentionally depends only on providers that
   * own aliases consumed by the `web` and `api` groups.
   *
   * SecurityServiceProvider is deliberately not a lifecycle dependency here:
   * RawNode Security may itself follow UnifiedServerServiceProvider. Requiring
   * Security before Middleware while Middleware precedes Routes creates the
   * cycle:
   *
   *   Routes -> HttpServer -> Unified -> Security -> Middleware -> Routes
   *
   * Security integrations are discovered through their registered container
   * bindings instead of a provider-order edge.
   */
  static optionalDependsOn = Object.freeze([
    'HttpServiceProvider',
    'SessionServiceProvider',
    'AuthServiceProvider',
    'AccessServiceProvider',
  ]);
  static after = MiddlewareServiceProvider.optionalDependsOn;

  /*
   * The route provider is the only required server-phase successor. It already
   * orders itself before HttpServerServiceProvider and Unified.
   */
  static before = Object.freeze([
    'rawnode.routes.server',
  ]);
  static priority = 83;
  static provides = Object.freeze([
    'middleware.registry',
    'middleware.catalog',
    'middleware.groups',
    'middleware.doctor',
    'middleware.context',
    'middleware.idempotency.store',
    'command.middleware.list',
    'command.middleware.doctor',
    'command.middleware.group',
  ]);

  constructor(app) {
    this.app = app;
    this._booted = false;
    this._hooksInstalled = false;
  }

  config() {
    const configured = configGet(this.app, 'middleware', {}) || {};
    return deepMerge(defaultConfig, configured);
  }

  register() {
    const app = this.app;
    const config = this.config();

    singleton(app, 'middleware.context', () => new MiddlewareContextManager());
    singleton(app, 'middleware.idempotency.store', () => new MemoryIdempotencyStore({
      maximumEntries: config.idempotency?.maximumEntries,
      ttlMs: config.idempotency?.ttlMs,
    }));
    singleton(app, 'middleware.registry', () => new MiddlewareRegistry({
      profile: config.profile,
      duplicatePolicy: config.duplicatePolicy,
      maxGroupDepth: config.maxGroupDepth,
    }));
    singleton(app, 'middleware.catalog', () => () => resolve(app, 'middleware.registry')?.snapshot?.());
    singleton(app, 'middleware.groups', () => () => resolve(app, 'middleware.registry')?.list?.().filter((entry) => entry.kind === 'group') || []);
    singleton(app, 'middleware.doctor', () => () => resolve(app, 'middleware.registry')?.doctor?.({
      hasBinding: (key) => has(app, key),
    }));

    singleton(app, 'command.middleware.list', () => new MiddlewareListCommand(app));
    singleton(app, 'command.middleware.doctor', () => new MiddlewareDoctorCommand(app));
    singleton(app, 'command.middleware.group', () => new MiddlewareGroupCommand(app));
    tag(app, 'command.middleware.list', COMMAND_TAG);
    tag(app, 'command.middleware.doctor', COMMAND_TAG);
    tag(app, 'command.middleware.group', COMMAND_TAG);

    this._installApplicationHelpers();
    this._installResolutionHooks();
  }

  async boot() {
    if (this._booted) return this.health();
    this._booted = true;
    const config = this.config();
    if (config.enabled === false) return this.health({ enabled: false });

    const registry = resolve(this.app, 'middleware.registry');
    this._registerFoundationAliases(registry, config);
    this._importProviderAliases(registry);
    this._registerGroups(registry, config);
    this._apply();

    const report = registry.doctor({ hasBinding: (key) => has(this.app, key) });
    if (config.required === true && !report.ok) {
      const error = new Error('RawNode middleware foundation failed readiness checks.');
      error.code = 'MIDDLEWARE_FOUNDATION_NOT_READY';
      error.details = report;
      throw error;
    }
    if (config.freezeAfterBoot === true) registry.freeze();
    if (config.bootSummary !== false) {
      const logger = resolve(this.app, 'logger') || console;
      logger?.info?.('[MiddlewareServiceProvider] Middleware foundation ready.', {
        aliases: registry.aliases.size,
        groups: registry.groups.size,
        conflicts: registry.conflicts.length,
        profile: registry.profile,
        frozen: registry.frozen,
      });
    }
    return this.health();
  }

  health(extra = {}) {
    const registry = resolve(this.app, 'middleware.registry');
    const report = registry?.doctor?.({ hasBinding: (key) => has(this.app, key) }) || { ok: false };
    return Object.freeze({
      ok: report.ok !== false,
      ready: this._booted && report.ok !== false,
      provider: MiddlewareServiceProvider.providerId,
      version: MiddlewareServiceProvider.version,
      aliases: registry?.aliases?.size || 0,
      groups: registry?.groups?.size || 0,
      profile: registry?.profile || this.config().profile,
      ...extra,
    });
  }

  _registerFoundationAliases(registry, config) {
    const app = this.app;
    registry.register('request.context', new RequestContextMiddleware({
      manager: resolve(app, 'middleware.context'),
    }), {
      owner: 'foundation',
      description: 'Create the canonical HTTP request context and request ID.',
      tags: ['context', 'observability'],
    });
    registry.register('request-context', registry.get('request.context').target, { owner: 'foundation' });

    registry.registerFactory('timeout', (value = config.timeout?.defaultMs) => {
      const timeoutMs = Math.min(parseDuration(value, config.timeout?.defaultMs), config.timeout?.maximumMs || Number.MAX_SAFE_INTEGER);
      return new TimeoutMiddleware({ timeoutMs });
    }, {
      owner: 'foundation', parameters: ['duration'], description: 'Bound downstream route execution by a deadline.', tags: ['operations'],
    });

    registry.registerFactory('concurrency', (limit = config.concurrency?.defaultLimit, maxQueue = config.concurrency?.maxQueue, waitTimeout = config.concurrency?.waitTimeoutMs) => new ConcurrencyMiddleware({
      limit: parseInteger(limit, config.concurrency?.defaultLimit || 32, 1, 1_000_000),
      maxQueue: parseInteger(maxQueue, config.concurrency?.maxQueue || 128, 0, 1_000_000),
      waitTimeoutMs: parseDuration(waitTimeout, config.concurrency?.waitTimeoutMs || 5_000),
    }), {
      owner: 'foundation', parameters: ['limit', 'maxQueue?', 'waitTimeout?'], description: 'Bound simultaneous route work and queued admissions.', tags: ['operations', 'backpressure'],
    });

    if (config.idempotency?.enabled !== false) {
      registry.register('idempotency', new IdempotencyMiddleware({
        store: resolve(app, 'middleware.idempotency.store'),
        ...config.idempotency,
      }), {
        owner: 'foundation', description: 'Deduplicate unsafe HTTP writes and replay bounded completed responses.', tags: ['operations', 'safety'],
      });
    }

    registry.register('maintenance', new MaintenanceMiddleware(config.maintenance || {}), {
      owner: 'foundation', description: 'Fail closed during application maintenance with bounded bypass policy.', tags: ['operations'],
    });
    registry.register('audit', new AuditMiddleware({ app, ...(config.audit || {}) }), {
      owner: 'foundation', description: 'Record a redacted request lifecycle audit event.', tags: ['observability', 'audit'],
    });
    registry.register('tenant.context', new TenantMiddleware(config.tenant || {}), {
      owner: 'foundation', description: 'Resolve and validate tenant context.', tags: ['context', 'tenancy'],
    });
    registry.register('tenant.required', new TenantMiddleware({ ...(config.tenant || {}), required: true }), {
      owner: 'foundation', description: 'Require a valid tenant context.', tags: ['context', 'tenancy'],
    });
    registry.register('locale', new LocaleMiddleware(config.locale || {}), {
      owner: 'foundation', description: 'Resolve the bounded request locale.', tags: ['context'],
    });
    registry.registerFactory('feature', (name) => new FeatureMiddleware({ app, feature: name }), {
      owner: 'foundation', parameters: ['feature'], description: 'Require an enabled application feature.', tags: ['context', 'feature-flags'],
    });
    registry.register('accept.json', new AcceptJsonMiddleware(), {
      owner: 'foundation', description: 'Require an Accept header compatible with JSON.', tags: ['request-contract'],
    });
    registry.register('require.json', new RequireJsonMiddleware(), {
      owner: 'foundation', description: 'Require JSON Content-Type for unsafe request bodies.', tags: ['request-contract'],
    });
    registry.register('no-store', new NoStoreMiddleware(), {
      owner: 'foundation', description: 'Disable intermediary and browser response caching.', tags: ['response'],
    });
    registry.registerFactory('cache.control', (...parts) => new CacheControlMiddleware({ value: parts.join(',') || 'public, max-age=60' }), {
      owner: 'foundation', parameters: ['directive', '...directives'], description: 'Apply an explicit Cache-Control response policy.', tags: ['response'],
    });
    registry.register('signed', new SignedRequestMiddleware(config.signed || {}), {
      owner: 'security', description: 'Verify a purpose-bounded HMAC URL signature and expiry.', requiredBindings: [], tags: ['security'],
    });
  }

  _importProviderAliases(registry) {
    const router = resolve(this.app, 'router');
    if (router?.middlewareMap) registry.importRouterMap(router.middlewareMap, { ownerResolver: inferOwner });
    const httpAliases = resolve(this.app, 'http.routeMiddleware');
    if (httpAliases && typeof httpAliases === 'object') registry.importRouterMap(httpAliases, { owner: 'http', ownerResolver: () => 'http' });

    const explicit = [
      ['session', 'session.middleware', 'session'],
      ['csrf', 'session.csrf.middleware', 'session'],
      ['auth.context', 'middleware.auth.context', 'auth'],
      ['role', 'middleware.role', 'access'],
      ['permission', 'middleware.permission', 'access'],
      ['canAny', 'middleware.canAny', 'access'],
      ['canAll', 'middleware.canAll', 'access'],
      ['security.context', 'middleware.security.context', 'security'],
      ['security.mfa', 'middleware.security.mfa', 'security'],
      ['security.recent', 'middleware.security.recent', 'security'],
      ['security.studio', 'middleware.security.studio', 'security'],
    ];
    for (const [alias, binding, owner] of explicit) {
      const target = resolve(this.app, binding);
      if (!target || registry.has(alias)) continue;
      registry.register(alias, normalizeBindingTarget(target), { owner, optional: true, requiredBindings: [binding] });
    }
  }

  _registerGroups(registry, config) {
    registry.group('web', config.groups?.web || [], {
      owner: 'foundation', required: true,
      description: 'Canonical browser/session route middleware stack.',
    });
    registry.group('api', config.groups?.api || [], {
      owner: 'foundation', required: true,
      description: 'Canonical JSON/stateless API route middleware stack.',
    });
  }

  _apply(target = null) {
    const registry = resolve(this.app, 'middleware.registry');
    if (!registry) return false;
    const router = target?.routes ? target : resolve(this.app, 'router');
    if (router) registry.applyToRouter(router);
    const kernel = target?.routeMiddleware ? target : resolveOptional(this.app, 'Kernel') || resolveOptional(this.app, 'kernel') || resolveOptional(this.app, 'http.kernel');
    if (kernel) registry.applyToKernel(kernel);
    return true;
  }

  _installResolutionHooks() {
    if (this._hooksInstalled) return;
    this._hooksInstalled = true;
    const container = this.app?.container;
    if (!container || typeof container.onResolved !== 'function') return;
    container.onResolved('router', (_key, router) => {
      try {
        const registry = resolveOptional(this.app, 'middleware.registry');
        if (!registry) return;
        if (!registry.frozen) registry.importRouterMap(router.middlewareMap || {}, { ownerResolver: inferOwner });
        registry.applyToRouter(router);
      } catch {}
    });
    const applyKernel = (_key, kernel) => {
      try { resolveOptional(this.app, 'middleware.registry')?.applyToKernel?.(kernel); } catch {}
    };
    container.onResolved('Kernel', applyKernel);
    container.onResolved('kernel', applyKernel);
    container.onResolved('http.kernel', applyKernel);
  }

  _installApplicationHelpers() {
    defineMethod(this.app, 'middlewareRegistry', () => resolve(this.app, 'middleware.registry'));
    defineMethod(this.app, 'middlewareCatalog', () => resolve(this.app, 'middleware.registry')?.snapshot?.());
    defineMethod(this.app, 'middlewareDoctor', () => resolve(this.app, 'middleware.registry')?.doctor?.({ hasBinding: (key) => has(this.app, key) }));
    defineMethod(this.app, 'middlewareGroup', (name) => resolve(this.app, 'middleware.registry')?.expandGroup?.(name));
  }
}

function normalizeBindingTarget(target) {
  if (typeof target === 'function') return target;
  if (typeof target?.handle === 'function') return target;
  return target;
}
function inferOwner(name) {
  const value = String(name || '');
  if (/^(auth|guest|mfa|verified|assurance|password\.|account\.|token\.|risk|abilities|ability\.|can$)/.test(value)) return 'auth';
  if (/^(role|permission|canAny|canAll|access\.)/.test(value)) return 'access';
  if (/^(session|csrf)/.test(value)) return 'session';
  if (/^(security|https|signed)/.test(value)) return 'security';
  if (/^(requestId|trustedProxy|cors|throttle|rateLimit|body|jsonBody|urlencoded)/.test(value)) return 'http';
  return 'legacy';
}
function singleton(app, key, factory) {
  if (has(app, key)) return;
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new Error(`[MiddlewareServiceProvider] Cannot register [${key}].`);
}
function tag(app, key, value) { try { (app?.container || app)?.tag?.(key, value); } catch {} }
function resolve(app, key) { return app?.resolve?.(key) ?? app?.container?.resolve?.(key); }
function resolveOptional(app, key) { try { return resolve(app, key); } catch { return null; } }
function has(app, key) { try { return !!(app?.container?.has?.(key) || app?.container?.bound?.(key) || app?.bound?.(key)); } catch { return false; } }
function configGet(app, key, fallback) {
  const config = resolveOptional(app, 'config');
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}
function deepMerge(...objects) {
  const output = {};
  for (const object of objects) {
    if (!object || typeof object !== 'object' || Array.isArray(object)) continue;
    for (const [key, value] of Object.entries(object)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && output[key] && typeof output[key] === 'object' && !Array.isArray(output[key])) output[key] = deepMerge(output[key], value);
      else output[key] = Array.isArray(value) ? value.slice() : value;
    }
  }
  return output;
}
function defineMethod(target, name, callback) {
  if (!target || typeof target[name] === 'function') return;
  Object.defineProperty(target, name, { configurable: true, enumerable: false, writable: false, value: callback });
}

export default MiddlewareServiceProvider;
