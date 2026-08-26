'use strict';

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function int(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function csv(name, fallback = []) {
  const value = process.env[name];
  if (value == null || value === '') return fallback;
  return String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
}

export default {
  defaults: {
    guard: process.env.ACCESS_GUARD || process.env.AUTH_GUARD || 'web',
    modelType: process.env.ACCESS_MODEL_TYPE || 'User',
    effect: process.env.ACCESS_DEFAULT_EFFECT || 'deny',
  },

  collections: {
    roles: process.env.ACCESS_ROLES_COLLECTION || 'roles',
    permissions: process.env.ACCESS_PERMISSIONS_COLLECTION || 'permissions',
    rolePermissions: process.env.ACCESS_ROLE_PERMISSIONS_COLLECTION || 'role_permissions',
    modelRoles: process.env.ACCESS_MODEL_ROLES_COLLECTION || 'model_roles',
    modelPermissions: process.env.ACCESS_MODEL_PERMISSIONS_COLLECTION || 'model_permissions',
    audit: process.env.ACCESS_AUDIT_COLLECTION || 'access_audit',
  },

  guards: csv('ACCESS_GUARDS', ['web', 'api', 'jwt', 'ws', 'cli']),

  tenancy: {
    enabled: bool('ACCESS_TENANCY', false),
    tenantKey: process.env.ACCESS_TENANT_KEY || 'tenant_id',
    teamKey: process.env.ACCESS_TEAM_KEY || 'team_id',
    globalTenant: null,
    globalTeam: null,
    allowGlobalFallback: process.env.ACCESS_ALLOW_GLOBAL_FALLBACK !== 'false',
  },

  superAdmin: {
    enabled: process.env.ACCESS_SUPER_ADMIN !== 'false',
    role: process.env.ACCESS_SUPER_ADMIN_ROLE || 'super-admin',
    permission: process.env.ACCESS_SUPER_ADMIN_PERMISSION || 'system.**',
    audit: process.env.ACCESS_SUPER_ADMIN_AUDIT !== 'false',
  },

  wildcard: {
    enabled: process.env.ACCESS_WILDCARDS !== 'false',
    delimiter: '.',
    allowGlobstar: true,
    allowBraces: true,
  },

  aliases: {
    abilities: {},
    permissions: {},
  },

  hierarchy: {
    // owner inherits everything below, admin inherits manager/editor, etc.
    owner: ['admin'],
    admin: ['manager', 'editor'],
    manager: ['editor'],
    editor: [],
  },

  cache: {
    enabled: process.env.ACCESS_CACHE !== 'false',
    store: process.env.ACCESS_CACHE_STORE || 'auth',
    ttl: process.env.ACCESS_CACHE_TTL || '5m',
    prefix: process.env.ACCESS_CACHE_PREFIX || 'rawnode:access:',
    versionPrefix: process.env.ACCESS_CACHE_VERSION_PREFIX || 'rawnode:access:v:',
    invalidateEvents: process.env.ACCESS_CACHE_EVENTS !== 'false',
    warmOnBoot: bool('ACCESS_CACHE_WARM_ON_BOOT', false),
  },

  policies: {
    autoDiscover: bool('ACCESS_POLICY_DISCOVERY', false),
    paths: ['app/Policies'],
    objectResultCache: false,
    slowMs: int('ACCESS_POLICY_SLOW_MS', 25),
  },

  middleware: {
    redirectTo: process.env.ACCESS_REDIRECT_TO || '/login',
    forbiddenRedirectTo: process.env.ACCESS_FORBIDDEN_REDIRECT_TO || null,
    json: bool('ACCESS_MIDDLEWARE_JSON', false),
    exposeReasonInProduction: false,
  },

  audit: {
    enabled: process.env.ACCESS_AUDIT !== 'false',
    store: process.env.ACCESS_AUDIT_STORE || 'events', // events | mongo | both | none
    redact: process.env.ACCESS_AUDIT_REDACT !== 'false',
  },

  metrics: {
    enabled: process.env.ACCESS_METRICS !== 'false',
    prefix: process.env.ACCESS_METRICS_PREFIX || 'rawnode_access',
    historyLimit: int('ACCESS_METRICS_HISTORY', 512),
    slowMs: int('ACCESS_SLOW_MS', 20),
  },

  defaultsSeed: {
    roles: [
      { name: 'super-admin', guard: 'web', system: true, description: 'Unrestricted system administrator.' },
      { name: 'admin', guard: 'web', system: false, description: 'Application administrator.' },
    ],
    permissions: [],
    rolePermissions: [
      { role: 'super-admin', permission: 'system.**', effect: 'allow', guard: 'web' },
    ],
  },
};
