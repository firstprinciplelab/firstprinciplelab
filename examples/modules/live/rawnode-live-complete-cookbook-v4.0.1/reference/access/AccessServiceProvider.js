'use strict';

// src/access/src/access/AccessServiceProvider.js
import defaultAccessConfig from '../../config/access.js';
import AccessManager from './AccessManager.js';
import AccessRegistrar from './AccessRegistrar.js';
import AccessCache from './AccessCache.js';
import AccessMetrics from './AccessMetrics.js';
import AccessAudit from './AccessAudit.js';
import PermissionMatcher from './PermissionMatcher.js';
import RoleHierarchy from './RoleHierarchy.js';
import PermissionResolver from './PermissionResolver.js';
import PolicyRegistry from './policies/PolicyRegistry.js';
import RoleRepository from './repositories/RoleRepository.js';
import PermissionRepository from './repositories/PermissionRepository.js';
import AssignmentRepository from './repositories/AssignmentRepository.js';
import { createRoleMiddleware } from './middleware/role.js';
import { createPermissionMiddleware } from './middleware/permission.js';
import { createCanMiddleware } from './middleware/can.js';
import { createCanAnyMiddleware } from './middleware/canAny.js';
import { createCanAllMiddleware } from './middleware/canAll.js';
import { AccessDoctorCommand } from './console/AccessDoctorCommand.js';
import { AccessCacheClearCommand } from './console/AccessCacheClearCommand.js';
import { AccessSyncCommand } from './console/AccessSyncCommand.js';
import { MakeRoleCommand } from './console/MakeRoleCommand.js';
import { MakePermissionCommand } from './console/MakePermissionCommand.js';
import { safeResolve, configGet } from './support/normalize.js';

function bind(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory);
  if (app?.container?.singleton) return app.container.singleton(key, factory);
  throw new Error(`[AccessServiceProvider] Cannot bind ${key}; container API not found.`);
}

function alias(app, abstract, target) {
  try { app?.alias?.(abstract, target); } catch {}
  try { app?.container?.alias?.(abstract, target); } catch {}
}

function deepMerge(...objects) {
  const out = {};
  for (const obj of objects) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
    for (const [key, value] of Object.entries(obj)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && out[key] && typeof out[key] === 'object' && !Array.isArray(out[key])) out[key] = deepMerge(out[key], value);
      else out[key] = Array.isArray(value) ? value.slice() : value;
    }
  }
  return out;
}

export class AccessServiceProvider {
  static priority = 9;
  static dependencies = ['app'];
  static provides = ['access', 'access.registrar', 'access.cache', 'access.metrics', 'access.audit', 'middleware.role', 'middleware.permission', 'middleware.canAny', 'middleware.canAll'];

  constructor(app) { this.app = app; this._booted = false; }

  config() {
    const cfg = safeResolve(this.app, 'config', null);
    return deepMerge(defaultAccessConfig, configGet(cfg, 'access', {}) || {});
  }

  register() {
    const app = this.app;
    const config = this.config();
    const db = () => safeResolve(app, 'db') || safeResolve(app, 'database') || safeResolve(app, 'rawmongo');
    const events = () => safeResolve(app, 'events');
    const logger = () => safeResolve(app, 'logger', console);

    bind(app, 'access.config', () => this.config());
    bind(app, 'access.metrics', () => new AccessMetrics(safeResolve(app, 'access.config').metrics || {}));
    bind(app, 'access.cache', () => new AccessCache({ cache: safeResolve(app, 'cache'), events: events(), metrics: safeResolve(app, 'access.metrics'), config: safeResolve(app, 'access.config').cache || {} }));
    bind(app, 'access.audit', () => new AccessAudit({ app, db, events: events(), logger: logger(), config: { ...(safeResolve(app, 'access.config').audit || {}), collection: safeResolve(app, 'access.config').collections?.audit } }));
    bind(app, 'access.matcher', () => new PermissionMatcher({ ...(safeResolve(app, 'access.config').wildcard || {}), aliases: safeResolve(app, 'access.config').aliases || {}, enabled: safeResolve(app, 'access.config').wildcard?.enabled !== false }));
    bind(app, 'access.hierarchy', () => new RoleHierarchy(safeResolve(app, 'access.config').hierarchy || {}));
    bind(app, 'access.policies', () => new PolicyRegistry(app));
    bind(app, 'access.roles', () => new RoleRepository({ app, db, config: safeResolve(app, 'access.config'), logger: logger() }));
    bind(app, 'access.permissions', () => new PermissionRepository({ app, db, config: safeResolve(app, 'access.config'), logger: logger() }));
    bind(app, 'access.assignments', () => new AssignmentRepository({ app, db, config: safeResolve(app, 'access.config'), logger: logger() }));
    bind(app, 'access.resolver', () => new PermissionResolver({ roles: safeResolve(app, 'access.roles'), permissions: safeResolve(app, 'access.permissions'), assignments: safeResolve(app, 'access.assignments'), cache: safeResolve(app, 'access.cache'), matcher: safeResolve(app, 'access.matcher'), hierarchy: safeResolve(app, 'access.hierarchy'), config: safeResolve(app, 'access.config'), metrics: safeResolve(app, 'access.metrics') }));
    bind(app, 'access', () => new AccessManager(safeResolve(app, 'access.config'), { app, auth: () => safeResolve(app, 'auth'), roles: safeResolve(app, 'access.roles'), permissions: safeResolve(app, 'access.permissions'), assignments: safeResolve(app, 'access.assignments'), resolver: safeResolve(app, 'access.resolver'), matcher: safeResolve(app, 'access.matcher'), hierarchy: safeResolve(app, 'access.hierarchy'), cache: safeResolve(app, 'access.cache'), audit: safeResolve(app, 'access.audit'), metrics: safeResolve(app, 'access.metrics'), policies: safeResolve(app, 'access.policies') }));
    bind(app, 'access.registrar', () => new AccessRegistrar(app, safeResolve(app, 'access'), safeResolve(app, 'access.config')));

    bind(app, 'middleware.role', () => (roles) => createRoleMiddleware(safeResolve(app, 'access'), roles));
    bind(app, 'middleware.permission', () => (permissions) => createPermissionMiddleware(safeResolve(app, 'access'), permissions));
    bind(app, 'middleware.access.can', () => (ability, ...args) => createCanMiddleware(safeResolve(app, 'access'), ability, ...args));
    bind(app, 'middleware.canAny', () => (abilities) => createCanAnyMiddleware(safeResolve(app, 'access'), abilities));
    bind(app, 'middleware.canAll', () => (abilities) => createCanAllMiddleware(safeResolve(app, 'access'), abilities));

    bind(app, 'command.access.doctor', () => new AccessDoctorCommand(app));
    bind(app, 'command.access.cache-clear', () => new AccessCacheClearCommand(app));
    bind(app, 'command.access.sync', () => new AccessSyncCommand(app));
    bind(app, 'command.access.role', () => new MakeRoleCommand(app));
    bind(app, 'command.access.permission', () => new MakePermissionCommand(app));

    alias(app, 'Access', 'access');
  }

  async boot() {
    if (this._booted) return;
    this._booted = true;
    const app = this.app;
    const access = safeResolve(app, 'access');
    globalThis.RawNodeAccess = access;
    safeResolve(app, 'access.registrar')?.registerGate?.();
    this.installMiddleware(app);
    if (this.config().cache?.warmOnBoot) await access.syncDefaults();
    await safeResolve(app, 'events')?.dispatch?.('access:ready', { guards: this.config().guards || [] });
  }

  installMiddleware(app) {
    const router = safeResolve(app, 'router', null);
    const access = safeResolve(app, 'access', null);
    if (!router || !access) return false;
    const existing = router.middlewareMap || Object.create(null);
    const accessMap = {
      role: (roles) => createRoleMiddleware(access, roles),
      permission: (permissions) => createPermissionMiddleware(access, permissions),
      canAny: (abilities) => createCanAnyMiddleware(access, abilities),
      canAll: (abilities) => createCanAllMiddleware(access, abilities),
      'access.can': (ability, ...args) => createCanMiddleware(access, ability, ...args),
    };

    // Preserve AuthServiceProvider's existing `can` alias when present.
    // Access still participates in `can:*` through gate.before(), so Gate.define() remains compatible.
    if (!existing.can) accessMap.can = (ability, ...args) => createCanMiddleware(access, ability, ...args);

    const map = { ...existing, ...accessMap };
    if (typeof router.setMiddlewareMap === 'function') router.setMiddlewareMap(map);
    else router.middlewareMap = map;
    return true;
  }
}

export default AccessServiceProvider;
