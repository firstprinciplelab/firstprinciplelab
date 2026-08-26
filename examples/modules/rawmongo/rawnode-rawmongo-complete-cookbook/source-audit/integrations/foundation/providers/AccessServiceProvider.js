'use strict';
// src/foundation/providers/AccessServiceProvider.js

import defaultAccessConfig from '#src/access/config/access.js';
import {
  AccessManager,
  AccessRegistrar,
  AccessCache,
  AccessMetrics,
  AccessAudit,
  PermissionMatcher,
  RoleHierarchy,
  PermissionResolver,
  PolicyRegistry,
  RoleRepository,
  PermissionRepository,
  AssignmentRepository,
  createRoleMiddleware,
  createPermissionMiddleware,
  createCanMiddleware,
  createCanAnyMiddleware,
  createCanAllMiddleware,
  createAdminMiddleware,
  AccessDoctorCommand,
  AccessCacheClearCommand,
  AccessSyncCommand,
  MakeRoleCommand,
  MakePermissionCommand,
} from '#access';

/* -------------------------------------------------------------------------- */
/* Small zero-dependency provider utilities                                    */
/* -------------------------------------------------------------------------- */

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);
const SECRETISH = /password|secret|token|cookie|authorization|hash|pepper|key|credential|private/i;
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function deepGet(obj, path, fallback = undefined) {
  if (!obj || typeof path !== 'string' || path.length === 0) return fallback;
  const parts = path.split('.');
  let cursor = obj;

  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }

  return cursor === undefined ? fallback : cursor;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;

  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }

  return deepGet(config, key, fallback);
}

function deepMerge(...objects) {
  const out = Object.create(null);

  for (const obj of objects) {
    if (!isPlainObject(obj)) continue;

    for (const [key, value] of Object.entries(obj)) {
      if (UNSAFE_KEYS.has(key)) continue;

      if (isPlainObject(value) && isPlainObject(out[key])) {
        out[key] = deepMerge(out[key], value);
        continue;
      }

      if (isPlainObject(value)) {
        out[key] = deepMerge(value);
        continue;
      }

      out[key] = Array.isArray(value) ? value.slice() : value;
    }
  }

  return out;
}

function envString(name) {
  const value = process.env[name];
  if (value === undefined || value === null) return undefined;
  const normalized = String(value).trim();
  return normalized.length ? normalized : undefined;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;

  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function parseInteger(value, fallback) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function nodeEnv() {
  return envString('APP_ENV') || envString('NODE_ENV') || 'production';
}

function isProduction() {
  return nodeEnv() === 'production';
}

function appName(app) {
  const cfg = safeResolve(app, 'config', null);
  return envString('RAWNODE_APP_NAME') || envString('APP_NAME') || configGet(cfg, 'app.name', 'rawnode') || 'rawnode';
}

function safeResolve(app, key, fallback = null) {
  try {
    if (typeof app?.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  try {
    if (typeof app?.container?.resolve === 'function') {
      const value = app.container.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  return fallback;
}

function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
  } catch {}

  try {
    if (typeof app?.container?.has === 'function' && app.container.has(key)) return true;
  } catch {}

  return false;
}

function resolveFirst(app, keys, fallback = null) {
  for (const key of keys || []) {
    const value = safeResolve(app, key, undefined);
    if (value !== undefined && value !== null) return value;
  }

  return fallback;
}

function resolveLogger(app) {
  const logger = resolveFirst(app, ['logger', 'log'], null);
  if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
  return console;
}

function log(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function resolveDb(app) {
  const direct = resolveFirst(app, ['db', 'database.db', 'rawmongo.db', 'mongo.db'], null);
  if (direct) return direct;

  const manager = resolveFirst(app, ['mongo', 'database', 'rawmongo'], null);
  if (manager && typeof manager.db === 'function') {
    try { return manager.db(); } catch { return null; }
  }

  return manager || null;
}

function resolveCache(app) {
  return resolveFirst(app, ['cache', 'cache.store', 'cache.default', 'cache.manager'], null);
}

function resolveEvents(app) {
  return resolveFirst(app, ['events', 'event.dispatcher', 'event.bus'], null);
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory, 'singleton');
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  if (typeof app?.container?.bind === 'function') return app.container.bind(key, factory, 'singleton');
  throw new Error(`[AccessServiceProvider] Cannot bind ${key}; container API not found.`);
}

function bindIfMissing(app, key, factory) {
  if (safeHas(app, key)) return false;
  bindSingleton(app, key, factory);
  return true;
}

function alias(app, abstract, target) {
  try { app?.alias?.(abstract, target); } catch {}
  try { app?.container?.alias?.(abstract, target); } catch {}
}

function tag(app, key, ...tags) {
  try { app?.tag?.(key, ...tags); } catch {}
  try { app?.container?.tag?.(key, ...tags); } catch {}
}

function redact(value, key = '') {
  if (Array.isArray(value)) return value.map((entry) => redact(entry, key));

  if (isPlainObject(value)) {
    const out = Object.create(null);
    for (const [childKey, childValue] of Object.entries(value)) {
      out[childKey] = redact(childValue, childKey);
    }
    return out;
  }

  if (SECRETISH.test(String(key || '')) && value !== undefined && value !== null && value !== '') {
    return '[redacted]';
  }

  return value;
}

function dispatchEvent(app, name, payload = {}) {
  try {
    const events = resolveEvents(app);
    if (events && typeof events.dispatch === 'function') return Promise.resolve(events.dispatch(name, payload));
  } catch {}

  return Promise.resolve(undefined);
}

function makeMiddlewareFactory(factory) {
  Object.defineProperty(factory, 'middlewareFactory', { value: true, configurable: true });
  return factory;
}

function joinPipeParams(...values) {
  const out = [];

  for (const value of values.flat()) {
    if (value === undefined || value === null) continue;
    const chunks = String(value)
      .split('|')
      .map((entry) => entry.trim())
      .filter(Boolean);
    out.push(...chunks);
  }

  return out.join('|');
}

function defaultProviderConfig() {
  return {
    enabled: parseBool(envString('ACCESS_ENABLED'), true),

    boot: {
      summary: parseBool(envString('ACCESS_BOOT_SUMMARY'), true),
      exposeGlobal: parseBool(envString('ACCESS_EXPOSE_GLOBAL'), true),
      syncDefaults: parseBool(envString('ACCESS_SYNC_DEFAULTS'), false),
      ensureIndexes: parseBool(envString('ACCESS_ENSURE_INDEXES'), false),
    },

    diagnostics: {
      logOnBoot: parseBool(envString('ACCESS_DIAGNOSTICS_LOG'), true),
      failFast: parseBool(envString('ACCESS_FAIL_FAST'), isProduction()),
    },
  };
}

function resolveAccessConfig(app) {
  const config = safeResolve(app, 'config', app?.config || null);
  const fromConfig =
    configGet(config, 'access', null) ||
    configGet(config, 'services.access', null) ||
    app?.config?.access ||
    {};

  const merged = deepMerge(defaultAccessConfig || {}, defaultProviderConfig(), fromConfig);

  merged.enabled = parseBool(envString('ACCESS_ENABLED'), merged.enabled !== false);

  merged.boot = {
    ...(merged.boot || {}),
    summary: parseBool(envString('ACCESS_BOOT_SUMMARY'), merged.boot?.summary !== false),
    exposeGlobal: parseBool(envString('ACCESS_EXPOSE_GLOBAL'), merged.boot?.exposeGlobal !== false),
    syncDefaults: parseBool(envString('ACCESS_SYNC_DEFAULTS'), merged.boot?.syncDefaults === true),
    ensureIndexes: parseBool(envString('ACCESS_ENSURE_INDEXES'), merged.boot?.ensureIndexes === true),
  };

  merged.diagnostics = {
    ...(merged.diagnostics || {}),
    logOnBoot: parseBool(envString('ACCESS_DIAGNOSTICS_LOG'), merged.diagnostics?.logOnBoot !== false),
    failFast: parseBool(envString('ACCESS_FAIL_FAST'), merged.diagnostics?.failFast === true),
  };

  merged.defaults = {
    ...(merged.defaults || {}),
    guard: envString('ACCESS_GUARD') || envString('AUTH_GUARD') || merged.defaults?.guard || 'web',
    modelType: envString('ACCESS_MODEL_TYPE') || merged.defaults?.modelType || 'User',
    effect: envString('ACCESS_DEFAULT_EFFECT') || merged.defaults?.effect || 'deny',
  };

  merged.collections = {
    ...(merged.collections || {}),
    roles: envString('ACCESS_ROLES_COLLECTION') || merged.collections?.roles || 'roles',
    permissions: envString('ACCESS_PERMISSIONS_COLLECTION') || merged.collections?.permissions || 'permissions',
    rolePermissions: envString('ACCESS_ROLE_PERMISSIONS_COLLECTION') || merged.collections?.rolePermissions || 'role_permissions',
    modelRoles: envString('ACCESS_MODEL_ROLES_COLLECTION') || merged.collections?.modelRoles || 'model_roles',
    modelPermissions: envString('ACCESS_MODEL_PERMISSIONS_COLLECTION') || merged.collections?.modelPermissions || 'model_permissions',
    audit: envString('ACCESS_AUDIT_COLLECTION') || merged.collections?.audit || 'access_audit',
  };

  merged.cache = {
    ...(merged.cache || {}),
    enabled: parseBool(envString('ACCESS_CACHE'), merged.cache?.enabled !== false),
    store: envString('ACCESS_CACHE_STORE') || merged.cache?.store || 'auth',
    ttl: envString('ACCESS_CACHE_TTL') || merged.cache?.ttl || '5m',
  };

  merged.audit = {
    ...(merged.audit || {}),
    enabled: parseBool(envString('ACCESS_AUDIT'), merged.audit?.enabled !== false),
    store: envString('ACCESS_AUDIT_STORE') || merged.audit?.store || 'events',
  };

  merged.metrics = {
    ...(merged.metrics || {}),
    enabled: parseBool(envString('ACCESS_METRICS'), merged.metrics?.enabled !== false),
    prefix: envString('ACCESS_METRICS_PREFIX') || merged.metrics?.prefix || 'rawnode_access',
    historyLimit: parseInteger(envString('ACCESS_METRICS_HISTORY'), merged.metrics?.historyLimit || 512),
    slowMs: parseInteger(envString('ACCESS_SLOW_MS'), merged.metrics?.slowMs || 20),
  };

  return merged;
}

function makeDeps(app) {
  return {
    app,
    db: () => resolveDb(app),
    cache: () => resolveCache(app),
    events: () => resolveEvents(app),
    logger: () => resolveLogger(app),
    auth: () => safeResolve(app, 'auth', null),
  };
}

function buildAccessMiddlewareMap(app, access, { includeCan = false } = {}) {
  const map = Object.create(null);

  // map.role = makeMiddlewareFactory((...roles) => createRoleMiddleware(access, joinPipeParams(...roles)));
  // map.permission = makeMiddlewareFactory((...permissions) => createPermissionMiddleware(access, joinPipeParams(...permissions)));
  // map.canAny = makeMiddlewareFactory((...abilities) => createCanAnyMiddleware(access, joinPipeParams(...abilities)));

    map.role = makeMiddlewareFactory((...roles) => createRoleMiddleware(access, joinPipeParams(...roles)));
  map.permission = makeMiddlewareFactory((...permissions) => createPermissionMiddleware(access, joinPipeParams(...permissions)));
  map.admin = makeMiddlewareFactory((...roles) => createAdminMiddleware(access, joinPipeParams(...roles)));
  map['access.admin'] = makeMiddlewareFactory((...roles) => createAdminMiddleware(access, joinPipeParams(...roles)));
  map.canAny = makeMiddlewareFactory((...abilities) => createCanAnyMiddleware(access, joinPipeParams(...abilities)));


  map.canAll = makeMiddlewareFactory((...abilities) => createCanAllMiddleware(access, joinPipeParams(...abilities)));
  map['access.can'] = makeMiddlewareFactory((ability, ...args) => createCanMiddleware(access, ability, ...args));

  if (includeCan) {
    map.can = makeMiddlewareFactory((ability, ...args) => createCanMiddleware(access, ability, ...args));
  }

  const accessConfig = resolveAccessConfig(app);
  const aliases = accessConfig.middleware?.aliases || accessConfig.middleware?.permissionAliases || {};
  for (const [aliasName, permissionSpec] of Object.entries(aliases || {})) {
    if (!aliasName || !permissionSpec) continue;
    map[aliasName] = createPermissionMiddleware(access, Array.isArray(permissionSpec) ? permissionSpec.join('|') : permissionSpec);
  }

  return map;
}

function installContainerMiddleware(app) {
  bindSingleton(app, 'access.middleware', () => {
    const access = safeResolve(app, 'access');
    return {
      // role: (...roles) => createRoleMiddleware(access, joinPipeParams(...roles)),
      // permission: (...permissions) => createPermissionMiddleware(access, joinPipeParams(...permissions)),
      // can: (ability, ...args) => createCanMiddleware(access, ability, ...args),


      role: (...roles) => createRoleMiddleware(access, joinPipeParams(...roles)),
      permission: (...permissions) => createPermissionMiddleware(access, joinPipeParams(...permissions)),
      admin: (...roles) => createAdminMiddleware(access, joinPipeParams(...roles)),
      can: (ability, ...args) => createCanMiddleware(access, ability, ...args),      canAny: (...abilities) => createCanAnyMiddleware(access, joinPipeParams(...abilities)),
      canAll: (...abilities) => createCanAllMiddleware(access, joinPipeParams(...abilities)),
    };
  });

   bindSingleton(app, 'middleware.role', () => makeMiddlewareFactory((...roles) => createRoleMiddleware(safeResolve(app, 'access'), joinPipeParams(...roles))));
  bindSingleton(app, 'middleware.permission', () => makeMiddlewareFactory((...permissions) => createPermissionMiddleware(safeResolve(app, 'access'), joinPipeParams(...permissions))));
  bindSingleton(app, 'middleware.admin', () => makeMiddlewareFactory((...roles) => createAdminMiddleware(safeResolve(app, 'access'), joinPipeParams(...roles))));
  bindSingleton(app, 'middleware.access.can', () => makeMiddlewareFactory((ability, ...args) => createCanMiddleware(safeResolve(app, 'access'), ability, ...args)));



  bindSingleton(app, 'middleware.canAny', () => makeMiddlewareFactory((...abilities) => createCanAnyMiddleware(safeResolve(app, 'access'), joinPipeParams(...abilities))));
  bindSingleton(app, 'middleware.canAll', () => makeMiddlewareFactory((...abilities) => createCanAllMiddleware(safeResolve(app, 'access'), joinPipeParams(...abilities))));

  // Never stomp AuthServiceProvider's `middleware.can`; Access joins `can:*` through gate.before().
  bindIfMissing(app, 'middleware.can', () => makeMiddlewareFactory((ability, ...args) => createCanMiddleware(safeResolve(app, 'access'), ability, ...args)));
}

function installRouterMiddleware(app) {
  const router = safeResolve(app, 'router', null);
  const access = safeResolve(app, 'access', null);
  if (!router || !access) return false;

  const existing = router.middlewareMap || Object.create(null);
  const accessMap = buildAccessMiddlewareMap(app, access, { includeCan: !existing.can });
  if (existing.admin) delete accessMap.admin;
  const next = { ...existing, ...accessMap };

  if (typeof router.aliases === 'function') {
    router.aliases(accessMap);
  } else if (typeof router.setMiddlewareMap === 'function') {
    router.setMiddlewareMap(next);
  } else {
    router.middlewareMap = next;
  }

  return Object.keys(accessMap);
}

function installKernelMiddleware(app) {
  const kernel = safeResolve(app, 'Kernel', null) || safeResolve(app, 'kernel', null) || safeResolve(app, 'http.kernel', null);
  const access = safeResolve(app, 'access', null);
  if (!kernel || !access) return false;

   if (!kernel.routeMiddleware) kernel.routeMiddleware = Object.create(null);
  const accessMap = buildAccessMiddlewareMap(app, access, { includeCan: !kernel.routeMiddleware.can });
  if (kernel.routeMiddleware.admin) delete accessMap.admin;
  Object.assign(kernel.routeMiddleware, accessMap);

  if (kernel.router) {
    if (typeof kernel.router.setMiddlewareMap === 'function') {
      kernel.router.setMiddlewareMap({ ...(kernel.router.middlewareMap || {}), ...kernel.routeMiddleware });
    } else {
      kernel.router.middlewareMap = { ...(kernel.router.middlewareMap || {}), ...kernel.routeMiddleware };
    }
  }

  return Object.keys(accessMap);
}

function installMiddlewareResolutionHooks(app) {
  const container = app?.container;
  if (!container || typeof container.onResolved !== 'function') return false;

  container.onResolved('router', (_key, router) => {
    try {
      const access = safeResolve(app, 'access', null);
      if (!access || !router) return;
      const existing = router.middlewareMap || Object.create(null);
      const map = buildAccessMiddlewareMap(app, access, { includeCan: !existing.can });
      if (typeof router.aliases === 'function') router.aliases(map);
      else if (typeof router.setMiddlewareMap === 'function') router.setMiddlewareMap({ ...existing, ...map });
      else router.middlewareMap = { ...existing, ...map };
    } catch {}
  });

  const applyKernel = (_key, kernel) => {
    try {
      const access = safeResolve(app, 'access', null);
      if (!access || !kernel) return;
      if (!kernel.routeMiddleware) kernel.routeMiddleware = Object.create(null);
      const map = buildAccessMiddlewareMap(app, access, { includeCan: !kernel.routeMiddleware.can });
      Object.assign(kernel.routeMiddleware, map);
      if (kernel.router) {
        if (typeof kernel.router.setMiddlewareMap === 'function') kernel.router.setMiddlewareMap({ ...(kernel.router.middlewareMap || {}), ...kernel.routeMiddleware });
        else kernel.router.middlewareMap = { ...(kernel.router.middlewareMap || {}), ...kernel.routeMiddleware };
      }
    } catch {}
  };

  container.onResolved('Kernel', applyKernel);
  container.onResolved('kernel', applyKernel);
  container.onResolved('http.kernel', applyKernel);

  return true;
}

function installAppHelpers(app) {
  if (typeof app.access !== 'function') app.access = () => safeResolve(app, 'access');
  if (typeof app.can !== 'function') app.can = (user, ability, subject = null, context = {}) => safeResolve(app, 'access')?.can?.(user, ability, subject, context);
  if (typeof app.cannot !== 'function') app.cannot = async (user, ability, subject = null, context = {}) => !(await app.can(user, ability, subject, context));
  if (typeof app.authorize !== 'function') app.authorize = (user, ability, subject = null, context = {}) => safeResolve(app, 'access')?.authorize?.(user, ability, subject, context);
}

function bindDiagnostics(app) {
  bindSingleton(app, 'access.diagnostics', () => ({
    inspect: () => providerDiagnostics(app, resolveAccessConfig(app), safeResolve(app, 'access', null)),
    redactedConfig: () => redact(resolveAccessConfig(app)),
    middlewareAliases: () => Object.keys(safeResolve(app, 'router', {})?.middlewareMap || {}).filter((key) => (
      key === 'role' ||
      key === 'permission' ||
      key === 'admin' ||
      key === 'access.admin' ||
      key === 'canAny' ||
      key === 'canAll' ||
      key === 'access.can' ||
      key === 'can'
    )),
    indexPlan: () => safeResolve(app, 'access.indexes')?.plan?.() || [],
  }));
}

function bindIndexPlan(app) {
  bindSingleton(app, 'access.indexes', () => ({
    plan() {
      const cfg = resolveAccessConfig(app);
      const collections = cfg.collections || {};
      return [
        {
          collection: collections.roles || 'roles',
          indexes: [
            { keys: { name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, options: { unique: true, name: 'roles_unique_scope' } },
            { keys: { guard: 1 }, options: { name: 'roles_guard' } },
            { keys: { tenant_id: 1 }, options: { name: 'roles_tenant' } },
            { keys: { team_id: 1 }, options: { name: 'roles_team' } },
            { keys: { system: 1 }, options: { name: 'roles_system' } },
            { keys: { expires_at: 1 }, options: { name: 'roles_expires_at' } },
            { keys: { deleted_at: 1 }, options: { name: 'roles_deleted_at' } },
          ],
        },
        {
          collection: collections.permissions || 'permissions',
          indexes: [
            { keys: { name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, options: { unique: true, name: 'permissions_unique_scope' } },
            { keys: { guard: 1 }, options: { name: 'permissions_guard' } },
            { keys: { group: 1 }, options: { name: 'permissions_group' } },
            { keys: { tags: 1 }, options: { name: 'permissions_tags' } },
            { keys: { tenant_id: 1 }, options: { name: 'permissions_tenant' } },
            { keys: { team_id: 1 }, options: { name: 'permissions_team' } },
            { keys: { system: 1 }, options: { name: 'permissions_system' } },
            { keys: { expires_at: 1 }, options: { name: 'permissions_expires_at' } },
            { keys: { deleted_at: 1 }, options: { name: 'permissions_deleted_at' } },
          ],
        },
        {
          collection: collections.modelRoles || 'model_roles',
          indexes: [
            { keys: { model_type: 1, model_id: 1, guard: 1, tenant_id: 1, team_id: 1 }, options: { name: 'model_roles_lookup' } },
            { keys: { model_type: 1, model_id: 1, role_name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, options: { unique: true, name: 'model_roles_unique_assignment' } },
            { keys: { role_name: 1 }, options: { name: 'model_roles_role_name' } },
            { keys: { role_id: 1 }, options: { name: 'model_roles_role_id' } },
            { keys: { expires_at: 1 }, options: { name: 'model_roles_expires_at' } },
            { keys: { deleted_at: 1 }, options: { name: 'model_roles_deleted_at' } },
          ],
        },
        {
          collection: collections.modelPermissions || 'model_permissions',
          indexes: [
            { keys: { model_type: 1, model_id: 1, guard: 1, tenant_id: 1, team_id: 1 }, options: { name: 'model_permissions_lookup' } },
            { keys: { model_type: 1, model_id: 1, permission_name: 1, effect: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, options: { unique: true, name: 'model_permissions_unique_assignment' } },
            { keys: { permission_name: 1 }, options: { name: 'model_permissions_permission_name' } },
            { keys: { permission_id: 1 }, options: { name: 'model_permissions_permission_id' } },
            { keys: { effect: 1 }, options: { name: 'model_permissions_effect' } },
            { keys: { expires_at: 1 }, options: { name: 'model_permissions_expires_at' } },
            { keys: { deleted_at: 1 }, options: { name: 'model_permissions_deleted_at' } },
          ],
        },
        {
          collection: collections.rolePermissions || 'role_permissions',
          indexes: [
            { keys: { role_name: 1, guard: 1, tenant_id: 1, team_id: 1 }, options: { name: 'role_permissions_lookup' } },
            { keys: { role_name: 1, permission_name: 1, effect: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, options: { unique: true, name: 'role_permissions_unique_assignment' } },
            { keys: { permission_name: 1 }, options: { name: 'role_permissions_permission_name' } },
            { keys: { permission_id: 1 }, options: { name: 'role_permissions_permission_id' } },
            { keys: { effect: 1 }, options: { name: 'role_permissions_effect' } },
            { keys: { expires_at: 1 }, options: { name: 'role_permissions_expires_at' } },
            { keys: { deleted_at: 1 }, options: { name: 'role_permissions_deleted_at' } },
          ],
        },
        {
          collection: collections.audit || 'access_audit',
          indexes: [
            { keys: { action: 1 }, options: { name: 'access_audit_action' } },
            { keys: { actor_id: 1 }, options: { name: 'access_audit_actor_id' } },
            { keys: { actor_type: 1 }, options: { name: 'access_audit_actor_type' } },
            { keys: { target_id: 1 }, options: { name: 'access_audit_target_id' } },
            { keys: { target_type: 1 }, options: { name: 'access_audit_target_type' } },
            { keys: { tenant_id: 1 }, options: { name: 'access_audit_tenant_id' } },
            { keys: { team_id: 1 }, options: { name: 'access_audit_team_id' } },
            { keys: { request_id: 1 }, options: { name: 'access_audit_request_id' } },
            { keys: { created_at: 1 }, options: { name: 'access_audit_created_at' } },
          ],
        },
      ];
    },

    async ensure() {
      const db = resolveDb(app);
      if (!db || typeof db.collection !== 'function') return { ok: false, reason: 'db_unavailable' };

      const created = [];
      for (const item of this.plan()) {
        const collection = db.collection(item.collection);
        if (!collection || typeof collection.createIndex !== 'function') continue;

        for (const index of item.indexes) {
          await collection.createIndex(index.keys, index.options || {});
          created.push({ collection: item.collection, name: index.options?.name || Object.keys(index.keys).join('_') });
        }
      }

      return { ok: true, created };
    },
  }));
}

function providerDiagnostics(app, accessConfig, access = null) {
  const errors = [];
  const warnings = [];
  const info = [];

  const hasDb = !!resolveDb(app);
  const hasCache = !!resolveCache(app);
  const hasEvents = !!resolveEvents(app);
  const hasAuth = safeHas(app, 'auth') || !!safeResolve(app, 'auth', null);
  const hasGate = safeHas(app, 'gate') || safeHas(app, 'auth.gate') || !!safeResolve(app, 'gate', null) || !!safeResolve(app, 'auth.gate', null);
  const hasRouter = !!safeResolve(app, 'router', null);

  if (accessConfig.enabled === false) info.push('Access is disabled by ACCESS_ENABLED=false or access.enabled=false.');
  if (!accessConfig.defaults?.guard) errors.push('access.defaults.guard is missing.');
  if (accessConfig.defaults?.effect && accessConfig.defaults.effect !== 'deny') warnings.push('access.defaults.effect is not deny; deny-by-default is recommended.');

  if (!access) warnings.push('access manager is not resolved yet.');
  if (!hasDb) warnings.push('No database binding found. Access will boot, but role/permission persistence needs db/mongo/database.');
  if (accessConfig.cache?.enabled !== false && !hasCache) info.push('No cache binding found. AccessCache will use in-process memory fallback.');
  if (accessConfig.audit?.enabled !== false && !hasEvents && accessConfig.audit?.store !== 'mongo') info.push('No events binding found. Access audit event dispatch will be skipped unless audit.store=mongo/both.');
  if ((accessConfig.audit?.store === 'mongo' || accessConfig.audit?.store === 'both') && !hasDb) warnings.push('access.audit.store requires db when set to mongo/both.');
  if (!hasAuth) info.push('Auth is not resolved yet. Access standalone APIs still work, but request middleware expects Auth or req.user.');
  if (!hasGate) info.push('Gate is not resolved yet. Access will retry through provider hooks, but gate.before integration is not active yet.');
  if (!hasRouter) info.push('Router is not resolved yet. Access middleware aliases will be installed through resolution hooks.');

  if (isProduction() && accessConfig.superAdmin?.enabled !== false && accessConfig.superAdmin?.role === 'super-admin') {
    info.push('Production super-admin role is enabled. Ensure assignment is tightly controlled and audited.');
  }

  return {
    ok: errors.length === 0,
    env: nodeEnv(),
    app: appName(app),
    errors,
    warnings,
    info,
    services: {
      access: !!access,
      auth: hasAuth,
      gate: hasGate,
      db: hasDb,
      cache: hasCache,
      events: hasEvents,
      router: hasRouter,
    },
    config: {
      defaultGuard: accessConfig.defaults?.guard || null,
      guards: accessConfig.guards || [],
      cache: {
        enabled: accessConfig.cache?.enabled !== false,
        store: accessConfig.cache?.store || 'auth',
        ttl: accessConfig.cache?.ttl || '5m',
      },
      audit: {
        enabled: accessConfig.audit?.enabled !== false,
        store: accessConfig.audit?.store || 'events',
      },
      metrics: {
        enabled: accessConfig.metrics?.enabled !== false,
        prefix: accessConfig.metrics?.prefix || 'rawnode_access',
      },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Provider                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Foundation AccessServiceProvider
 * ---------------------------------------------------------------------------
 * Bridges RawNode Access into the RawNode application lifecycle.
 *
 * Responsibilities:
 * - binds the authorization manager plus explicit enterprise sub-services
 * - wires RBAC repositories, permission resolver, matcher, hierarchy, policies
 * - registers container, router, and kernel middleware aliases
 * - integrates with existing Auth Gate without replacing Auth's `can` middleware
 * - exposes diagnostics, index planning, app helpers, lifecycle events, metrics
 * - boots safely without cache/events/db and stays async/non-blocking
 */
export class AccessServiceProvider {
  static priority = 9;
  static deferred = false;
  static dependencies = ['app'];
  static provides = [
    'access',
    'access.config',
    'access.manager',
    'access.registrar',
    'access.cache',
    'access.metrics',
    'access.audit',
    'access.matcher',
    'access.hierarchy',
    'access.policies',
    'access.roles',
    'access.permissions',
    'access.assignments',
    'access.resolver',
    'access.middleware',
    'access.diagnostics',
    'access.indexes',
    'middleware.role',
    'middleware.permission',
     'middleware.admin',
    'middleware.access.can',
    'middleware.canAny',
    'middleware.canAll',
    'command.access.doctor',
    'command.access.cache-clear',
    'command.access.sync',
    'command.access.role',
    'command.access.permission',
  ];

  constructor(app) {
    this.app = app;
    this._booted = false;
    this._config = null;
  }

  config() {
    this._config = resolveAccessConfig(this.app);
    return this._config;
  }

  register() {
    const app = this.app;
    const deps = makeDeps(app);
    const accessConfig = this.config();
    const logger = resolveLogger(app);

    bindSingleton(app, 'access.config', () => resolveAccessConfig(app));

    bindSingleton(app, 'access.metrics', () => new AccessMetrics(resolveAccessConfig(app).metrics || {}));

    bindSingleton(app, 'access.cache', () => new AccessCache({
      cache: deps.cache(),
      events: deps.events(),
      metrics: safeResolve(app, 'access.metrics'),
      config: resolveAccessConfig(app).cache || {},
    }));

    bindSingleton(app, 'access.audit', () => {
      const cfg = resolveAccessConfig(app);
      return new AccessAudit({
        app,
        db: deps.db,
        events: deps.events(),
        logger: deps.logger(),
        config: {
          ...(cfg.audit || {}),
          collection: cfg.collections?.audit || 'access_audit',
        },
      });
    });

    bindSingleton(app, 'access.matcher', () => {
      const cfg = resolveAccessConfig(app);
      return new PermissionMatcher({
        ...(cfg.wildcard || {}),
        aliases: cfg.aliases || {},
        enabled: cfg.wildcard?.enabled !== false,
      });
    });

    bindSingleton(app, 'access.hierarchy', () => new RoleHierarchy(resolveAccessConfig(app).hierarchy || {}));
    bindSingleton(app, 'access.policies', () => new PolicyRegistry(app));

    bindSingleton(app, 'access.roles', () => new RoleRepository({
      app,
      db: deps.db,
      config: resolveAccessConfig(app),
      logger: deps.logger(),
    }));

    bindSingleton(app, 'access.permissions', () => new PermissionRepository({
      app,
      db: deps.db,
      config: resolveAccessConfig(app),
      logger: deps.logger(),
    }));

    bindSingleton(app, 'access.assignments', () => new AssignmentRepository({
      app,
      db: deps.db,
      config: resolveAccessConfig(app),
      logger: deps.logger(),
    }));

    bindSingleton(app, 'access.resolver', () => new PermissionResolver({
      roles: safeResolve(app, 'access.roles'),
      permissions: safeResolve(app, 'access.permissions'),
      assignments: safeResolve(app, 'access.assignments'),
      cache: safeResolve(app, 'access.cache'),
      matcher: safeResolve(app, 'access.matcher'),
      hierarchy: safeResolve(app, 'access.hierarchy'),
      config: resolveAccessConfig(app),
      metrics: safeResolve(app, 'access.metrics'),
    }));

    bindSingleton(app, 'access', () => new AccessManager(resolveAccessConfig(app), {
      app,
      auth: deps.auth,
      roles: safeResolve(app, 'access.roles'),
      permissions: safeResolve(app, 'access.permissions'),
      assignments: safeResolve(app, 'access.assignments'),
      resolver: safeResolve(app, 'access.resolver'),
      matcher: safeResolve(app, 'access.matcher'),
      hierarchy: safeResolve(app, 'access.hierarchy'),
      cache: safeResolve(app, 'access.cache'),
      audit: safeResolve(app, 'access.audit'),
      metrics: safeResolve(app, 'access.metrics'),
      policies: safeResolve(app, 'access.policies'),
    }));

    bindSingleton(app, 'access.manager', () => safeResolve(app, 'access'));
    bindSingleton(app, 'access.registrar', () => new AccessRegistrar(app, safeResolve(app, 'access'), resolveAccessConfig(app)));

    installContainerMiddleware(app);
    installMiddlewareResolutionHooks(app);
    installAppHelpers(app);
    bindDiagnostics(app);
    bindIndexPlan(app);

    bindSingleton(app, 'command.access.doctor', () => new AccessDoctorCommand(app));
    bindSingleton(app, 'command.access.cache-clear', () => new AccessCacheClearCommand(app));
    bindSingleton(app, 'command.access.sync', () => new AccessSyncCommand(app));
    bindSingleton(app, 'command.access.role', () => new MakeRoleCommand(app));
    bindSingleton(app, 'command.access.permission', () => new MakePermissionCommand(app));

    alias(app, 'Access', 'access');

    tag(app, 'access', 'access', 'security');
    tag(app, 'access.metrics', 'access', 'observability');
    tag(app, 'access.audit', 'access', 'observability');
    tag(app, 'access.cache', 'access', 'cache');

    log(logger, 'debug', '[AccessServiceProvider] bindings registered', {
      defaultGuard: accessConfig.defaults?.guard,
      guards: accessConfig.guards || [],
      cacheStore: accessConfig.cache?.store || 'auth',
    });
  }

  async boot() {
    if (this._booted) return;
    this._booted = true;

    const app = this.app;
    const logger = resolveLogger(app);
    const access = safeResolve(app, 'access', null);
    const accessConfig = resolveAccessConfig(app);

    if (accessConfig.enabled === false) {
      log(logger, 'info', '[AccessServiceProvider] disabled');
      return;
    }

    if (accessConfig.boot?.exposeGlobal !== false) {
      globalThis.RawNodeAccess = access;
    }

    const gateIntegrated = safeResolve(app, 'access.registrar')?.registerGate?.() === true;
    const routerAliases = installRouterMiddleware(app);
    const kernelAliases = installKernelMiddleware(app);

    let defaults = null;
    if (accessConfig.boot?.syncDefaults === true || accessConfig.cache?.warmOnBoot === true) {
      try {
        defaults = await access?.syncDefaults?.();
      } catch (err) {
        log(logger, 'warn', '[AccessServiceProvider] default role/permission sync failed:', err?.message || err);
        if (accessConfig.diagnostics?.failFast === true) throw err;
      }
    }

    let indexes = null;
    if (accessConfig.boot?.ensureIndexes === true) {
      try {
        indexes = await safeResolve(app, 'access.indexes')?.ensure?.();
      } catch (err) {
        log(logger, 'warn', '[AccessServiceProvider] index ensure failed:', err?.message || err);
        if (accessConfig.diagnostics?.failFast === true) throw err;
      }
    }

    const diagnostics = providerDiagnostics(app, accessConfig, access);
    if (accessConfig.diagnostics?.logOnBoot !== false) {
      if (diagnostics.errors.length) log(logger, 'error', '[AccessServiceProvider] configuration errors', diagnostics.errors);
      if (diagnostics.warnings.length) log(logger, 'warn', '[AccessServiceProvider] configuration warnings', diagnostics.warnings);
      if (diagnostics.info.length) log(logger, 'info', '[AccessServiceProvider] configuration info', diagnostics.info);
    }

    if (diagnostics.errors.length && accessConfig.diagnostics?.failFast === true) {
      throw new Error(`[AccessServiceProvider] Access configuration failed: ${diagnostics.errors.join('; ')}`);
    }

    try {
      access?.metrics?.inc?.('provider_boot_total', { env: nodeEnv() });
    } catch {}

    await dispatchEvent(app, 'access:ready', {
      guards: accessConfig.guards || [],
      defaultGuard: accessConfig.defaults?.guard,
      gateIntegrated,
      routerAliases,
      kernelAliases,
      defaults,
      indexes,
      diagnostics: {
        ok: diagnostics.ok,
        errors: diagnostics.errors.length,
        warnings: diagnostics.warnings.length,
      },
    });

    if (accessConfig.boot?.summary !== false) {
      // log(logger, 'info', '[AccessServiceProvider] Ready', {
      //   defaultGuard: accessConfig.defaults?.guard,
      //   guards: accessConfig.guards || [],
      //   cache: accessConfig.cache?.enabled !== false ? accessConfig.cache?.store || 'auth' : false,
      //   audit: accessConfig.audit?.enabled !== false ? accessConfig.audit?.store || 'events' : false,
      //   gateIntegrated,
      //   routerAliases,
      // });
    }
  }

  async teardown() {
    const app = this.app;
    const logger = resolveLogger(app);

    try {
      await safeResolve(app, 'access.cache', null)?.clear?.();
    } catch (err) {
      log(logger, 'warn', '[AccessServiceProvider] access cache clear failed:', err?.message || err);
    }

    await dispatchEvent(app, 'access:stopped', { at: Date.now() });
  }

  installMiddleware(app = this.app) {
    return installRouterMiddleware(app);
  }
}

export default AccessServiceProvider;
