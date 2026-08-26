# RawNode Access Implementation Pack

This pack contains the full RawNode Access module as ESM source files plus migrations, config, facade, middleware, CLI commands, and tests. Apply each file using the Anchor / Action / Payload protocol.

## Package import alias patch

**File**: package.json

**Anchor**: Locate this exact block:

```json
    "#auth": "./src/auth/index.js",
    "#auth/*": "./src/auth/*",
```

**Action**: Insert after it:

**Payload**:

```json
    "#access": "./src/access/index.js",
    "#access/*": "./src/access/*",
```

## Optional User model patch

**File**: app/Models/User.js

**Anchor**: Locate this exact line:

```js
import { Model } from '#rawmongo';
```

**Action**: Replace it with:

**Payload**:

```js
import { Model } from '#rawmongo';
import { Authorizable } from '#access';
```

**File**: app/Models/User.js

**Anchor**: Locate this exact line:

```js
export class User extends Model {
```

**Action**: Replace it with:

**Payload**:

```js
export class User extends Authorizable(Model) {
```

## Provider registration

Register `AccessServiceProvider` after `AuthServiceProvider` in your provider list. The provider has `static priority = 9`, so it naturally boots after Auth priority 8. If your app uses a config providers array, add `AccessServiceProvider` next to Auth. If you manually register providers, call `app.register(new AccessServiceProvider(app))` after Auth.


---

**File**: config/access.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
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

```

---

**File**: database/migrations/20260704000100_create_roles_collection.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Schema } from '../../src/index.js';

export default class CreateRolesCollection {
  async up() {
    await Schema.create('roles', (collection) => {
      collection.index({ name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'roles_unique_scope' });
      collection.index('guard');
      collection.index('tenant_id');
      collection.index('team_id');
      collection.index('system');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('roles'); }
}

```

---

**File**: database/migrations/20260704000200_create_permissions_collection.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Schema } from '../../src/index.js';

export default class CreatePermissionsCollection {
  async up() {
    await Schema.create('permissions', (collection) => {
      collection.index({ name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'permissions_unique_scope' });
      collection.index('guard');
      collection.index('group');
      collection.index('tags');
      collection.index('tenant_id');
      collection.index('team_id');
      collection.index('system');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('permissions'); }
}

```

---

**File**: database/migrations/20260704000300_create_model_roles_collection.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Schema } from '../../src/index.js';

export default class CreateModelRolesCollection {
  async up() {
    await Schema.create('model_roles', (collection) => {
      collection.index({ model_type: 1, model_id: 1, guard: 1, tenant_id: 1, team_id: 1 }, { name: 'model_roles_lookup' });
      collection.index({ model_type: 1, model_id: 1, role_name: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'model_roles_unique_assignment' });
      collection.index('role_name');
      collection.index('role_id');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('model_roles'); }
}

```

---

**File**: database/migrations/20260704000400_create_model_permissions_collection.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Schema } from '../../src/index.js';

export default class CreateModelPermissionsCollection {
  async up() {
    await Schema.create('model_permissions', (collection) => {
      collection.index({ model_type: 1, model_id: 1, guard: 1, tenant_id: 1, team_id: 1 }, { name: 'model_permissions_lookup' });
      collection.index({ model_type: 1, model_id: 1, permission_name: 1, effect: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'model_permissions_unique_assignment' });
      collection.index('permission_name');
      collection.index('permission_id');
      collection.index('effect');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('model_permissions'); }
}

```

---

**File**: database/migrations/20260704000500_create_role_permissions_collection.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Schema } from '../../src/index.js';

export default class CreateRolePermissionsCollection {
  async up() {
    await Schema.create('role_permissions', (collection) => {
      collection.index({ role_name: 1, guard: 1, tenant_id: 1, team_id: 1 }, { name: 'role_permissions_lookup' });
      collection.index({ role_name: 1, permission_name: 1, effect: 1, guard: 1, tenant_id: 1, team_id: 1, deleted_at: 1 }, { unique: true, name: 'role_permissions_unique_assignment' });
      collection.index('role_id');
      collection.index('permission_id');
      collection.index('permission_name');
      collection.index('effect');
      collection.index('expires_at');
      collection.index('deleted_at');
    });
  }

  async down() { await Schema.drop('role_permissions'); }
}

```

---

**File**: database/migrations/20260704000600_create_access_audit_collection_optional.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Schema } from '../../src/index.js';

export default class CreateAccessAuditCollectionOptional {
  async up() {
    await Schema.create('access_audit', (collection) => {
      collection.index('action');
      collection.index('actor_id');
      collection.index('actor_type');
      collection.index('target_id');
      collection.index('target_type');
      collection.index('tenant_id');
      collection.index('team_id');
      collection.index('request_id');
      collection.index('created_at');
    });
  }

  async down() { await Schema.drop('access_audit'); }
}

```

---

**File**: src/access/AccessAudit.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { modelId, modelType, sanitizeObject } from './support/normalize.js';

export class AccessAudit {
  constructor({ app = null, db = null, events = null, logger = console, config = {} } = {}) {
    this.app = app;
    this.db = db;
    this.events = events;
    this.logger = logger || console;
    this.config = config || {};
    this.enabled = this.config.enabled !== false;
    this.collection = this.config.collection || this.config.collections?.audit || 'access_audit';
    this.store = this.config.store || 'events';
  }

  async record(action, payload = {}, context = null) {
    if (!this.enabled || this.store === 'none') return null;
    const entry = this._entry(action, payload, context);

    if (this.store === 'events' || this.store === 'both') {
      await this._dispatch(action, entry);
    }

    if (this.store === 'mongo' || this.store === 'both') {
      await this._insert(entry);
    }

    return entry;
  }

  async decision(decision) {
    const event = decision?.allowed ? 'access:decision:allowed' : 'access:decision:denied';
    return this.record(event, { decision: decision?.toJSON?.() || decision }, decision?.context || null);
  }

  _entry(action, payload, context) {
    const actor = context?.actor || context?.user || payload?.actor || null;
    return sanitizeObject({
      action,
      actor_id: payload.actor_id ?? modelId(actor),
      actor_type: payload.actor_type ?? (actor ? modelType(actor) : null),
      target_id: payload.target_id ?? modelId(payload.target),
      target_type: payload.target_type ?? (payload.target ? modelType(payload.target) : null),
      old_value: payload.old_value ?? null,
      new_value: payload.new_value ?? null,
      tenant_id: context?.tenantId ?? payload.tenant_id ?? null,
      team_id: context?.teamId ?? payload.team_id ?? null,
      request_id: context?.requestId ?? payload.request_id ?? null,
      ip: context?.ip ?? payload.ip ?? null,
      user_agent: context?.userAgent ?? payload.user_agent ?? null,
      metadata: payload.metadata || payload.meta || {},
      created_at: new Date(),
    });
  }

  async _dispatch(action, entry) {
    try {
      const events = this.events || this.app?.resolve?.('events');
      if (events && typeof events.dispatch === 'function') await events.dispatch(action, entry);
    } catch (err) {
      this.logger?.warn?.('[access:audit] event dispatch failed', err?.message || err);
    }
  }

  async _insert(entry) {
    try {
      const db = typeof this.db === 'function' ? this.db() : (this.db || this.app?.resolve?.('db') || this.app?.resolve?.('database') || null);
      const collection = db?.collection?.(this.collection);
      if (collection?.insertOne) await collection.insertOne(entry);
      else if (collection?.insert) await collection.insert(entry);
    } catch (err) {
      this.logger?.warn?.('[access:audit] insert failed', err?.message || err);
    }
  }
}

export default AccessAudit;

```

---

**File**: src/access/AccessCache.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { modelId, modelType, normalizeNullableId } from './support/normalize.js';

function seconds(ttl) {
  if (typeof ttl === 'number') return ttl;
  const s = String(ttl || '').trim().toLowerCase();
  const m = /^(\d+)(ms|s|m|h|d)?$/.exec(s);
  if (!m) return 300;
  const n = Number(m[1]);
  const unit = m[2] || 's';
  if (unit === 'ms') return Math.max(1, Math.ceil(n / 1000));
  if (unit === 'm') return n * 60;
  if (unit === 'h') return n * 3600;
  if (unit === 'd') return n * 86400;
  return n;
}

export class AccessCache {
  constructor({ cache = null, events = null, config = {}, metrics = null } = {}) {
    this.cache = cache;
    this.events = events;
    this.metrics = metrics;
    this.enabled = config.enabled !== false;
    this.prefix = config.prefix || 'rawnode:access:';
    this.versionPrefix = config.versionPrefix || `${this.prefix}v:`;
    this.ttl = seconds(config.ttl || 300);
    this.memory = new Map();
    this.versions = new Map();
  }

  keyFor(user, context = {}) {
    const type = modelType(user, context.modelType || 'User');
    const id = modelId(user);
    const guard = context.guard || 'web';
    const tenant = normalizeNullableId(context.tenantId ?? context.tenant_id) || '_global';
    const team = normalizeNullableId(context.teamId ?? context.team_id) || '_global';
    const version = context.version ?? this.versionForSync(type, id, guard, tenant, team);
    return `${this.prefix}map:${type}:${id}:${guard}:${tenant}:${team}:v${version}`;
  }

  versionKey(type, id, guard, tenant = '_global', team = '_global') {
    return `${this.versionPrefix}${type}:${id}:${guard}:${tenant}:${team}`;
  }

  versionForSync(type, id, guard, tenant = '_global', team = '_global') {
    return this.versions.get(this.versionKey(type, id, guard, tenant, team)) || 1;
  }

  async versionFor(type, id, guard, tenant = '_global', team = '_global') {
    const key = this.versionKey(type, id, guard, tenant, team);
    const external = await this._get(key);
    if (external) return Number(external) || 1;
    return this.versionForSync(type, id, guard, tenant, team);
  }

  async get(key) {
    if (!this.enabled) return undefined;
    const value = await this._get(key);
    this.metrics?.cache?.(value !== undefined);
    return value;
  }

  async put(key, value, ttl = this.ttl) {
    if (!this.enabled) return false;
    return this._set(key, value, ttl);
  }

  async forget(key) {
    this.memory.delete(key);
    const c = this.cache;
    try {
      if (c?.delete) return await c.delete(key);
      if (c?.del) return await c.del(key);
      if (c?.forget) return await c.forget(key);
    } catch {}
    return true;
  }

  async bumpFor(user, context = {}) {
    const type = modelType(user, context.modelType || 'User');
    const id = modelId(user);
    return this.bump(type, id, context.guard || 'web', normalizeNullableId(context.tenantId) || '_global', normalizeNullableId(context.teamId) || '_global');
  }

  async bump(type, id, guard = 'web', tenant = '_global', team = '_global') {
    const key = this.versionKey(type, id, guard, tenant, team);
    const next = Date.now();
    this.versions.set(key, next);
    await this._set(key, next, 0);
    await this.events?.dispatch?.('access:cache:invalidated', { type, id, guard, tenant, team, version: next });
    return next;
  }

  async clear() {
    this.memory.clear();
    await this.events?.dispatch?.('access:cache:cleared', { at: Date.now() });
  }

  async _get(key) {
    const mem = this.memory.get(key);
    if (mem && (!mem.expiresAt || mem.expiresAt > Date.now())) return mem.value;
    if (mem) this.memory.delete(key);

    const c = this.cache;
    try {
      if (c?.get) return await c.get(key);
      if (c?.repository) return await c.repository().get(key);
    } catch {}
    return undefined;
  }

  async _set(key, value, ttl) {
    const expiresAt = ttl ? Date.now() + seconds(ttl) * 1000 : 0;
    this.memory.set(key, { value, expiresAt });
    const c = this.cache;
    try {
      if (c?.put) return await c.put(key, value, ttl);
      if (c?.set) return await c.set(key, value, ttl);
      if (c?.repository) return await c.repository().put(key, value, ttl);
    } catch {}
    return true;
  }
}

export default AccessCache;

```

---

**File**: src/access/AccessContext.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { modelId, normalizeGuard, normalizeNullableId, safeResolve, sanitizeObject } from './support/normalize.js';

function header(req, name) {
  const headers = req?.headers || {};
  return headers[name] || headers[name.toLowerCase()] || headers[name.toUpperCase()] || null;
}

function wantsJson(req, force = false) {
  if (force) return true;
  const accept = String(header(req, 'accept') || '').toLowerCase();
  const xhr = String(header(req, 'x-requested-with') || '').toLowerCase();
  const path = String(req?.url || req?.path || '');
  return accept.includes('application/json') || xhr === 'xmlhttprequest' || path.startsWith('/api/');
}

export class AccessContext {
  constructor(data = {}) {
    Object.assign(this, data);
    this.kind = data.kind || 'manual';
    this.guard = normalizeGuard(data.guard || data.guardName || 'web');
    this.tenantId = normalizeNullableId(data.tenantId ?? data.tenant_id);
    this.teamId = normalizeNullableId(data.teamId ?? data.team_id);
    this.actor = data.actor || data.user || null;
    this.actorId = normalizeNullableId(data.actorId ?? modelId(this.actor));
    this.requestId = data.requestId || data.request_id || null;
    this.meta = sanitizeObject(data.meta || {});
  }

  static from(input = {}, overrides = {}) {
    if (input instanceof AccessContext) return new AccessContext({ ...input, ...overrides });
    if (input?.req || input?.request || input?.headers || input?.method) {
      const req = input.req || input.request || input;
      return AccessContext.fromRequest(req, overrides);
    }
    if (input?.socket || input?.connection) return AccessContext.fromSocket(input.socket || input.connection, overrides);
    return new AccessContext({ ...input, ...overrides });
  }

  static fromRequest(req, overrides = {}) {
    const user = overrides.user || req?.user || null;
    const guard = overrides.guard || req?.guard || req?.auth?.name || req?.auth?.guard || 'web';
    return new AccessContext({
      kind: 'http',
      req,
      request: req,
      res: overrides.res || req?.res || null,
      user,
      actor: user,
      guard,
      method: String(req?.method || '').toUpperCase(),
      path: typeof req?.path === 'function' ? req.path() : (req?.path || req?.url || ''),
      ip: req?.clientIp || req?.ip || req?.socket?.remoteAddress || req?.raw?.socket?.remoteAddress || null,
      userAgent: header(req, 'user-agent'),
      requestId: header(req, 'x-request-id') || req?.id || null,
      tenantId: overrides.tenantId ?? req?.tenant_id ?? req?.tenantId ?? req?.params?.tenant ?? req?.headers?.['x-tenant-id'],
      teamId: overrides.teamId ?? req?.team_id ?? req?.teamId ?? req?.params?.team ?? req?.headers?.['x-team-id'],
      wantsJson: wantsJson(req, overrides.json === true),
      params: req?.params || {},
      query: req?.query || {},
      meta: overrides.meta,
      ...overrides,
    });
  }

  static fromSocket(socket, overrides = {}) {
    return new AccessContext({
      kind: 'ws',
      socket,
      user: overrides.user || socket?.user || socket?.auth?.user || null,
      actor: overrides.user || socket?.user || socket?.auth?.user || null,
      guard: overrides.guard || socket?.guard || 'ws',
      ip: socket?.ip || socket?.remoteAddress || socket?.request?.socket?.remoteAddress || null,
      tenantId: overrides.tenantId ?? socket?.tenant_id ?? socket?.tenantId,
      teamId: overrides.teamId ?? socket?.team_id ?? socket?.teamId,
      ...overrides,
    });
  }

  static cli(overrides = {}) {
    return new AccessContext({ kind: 'cli', guard: 'cli', ...overrides });
  }

  with(overrides = {}) {
    return new AccessContext({ ...this, ...overrides });
  }
}

export default AccessContext;

```

---

**File**: src/access/AccessDecision.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class AccessDecision {
  constructor({ allowed = false, reason = 'unknown', ability = null, user = null, subject = null, context = null, source = null, matched = null, meta = {} } = {}) {
    this.allowed = allowed === true;
    this.denied = !this.allowed;
    this.reason = reason;
    this.ability = ability;
    this.user = user;
    this.subject = subject;
    this.context = context;
    this.source = source;
    this.matched = matched;
    this.meta = meta || {};
    this.at = Date.now();
  }

  static allow(reason = 'allowed', data = {}) {
    return new AccessDecision({ ...data, allowed: true, reason });
  }

  static deny(reason = 'denied', data = {}) {
    return new AccessDecision({ ...data, allowed: false, reason });
  }

  static abstain(reason = 'abstain', data = {}) {
    return new AccessDecision({ ...data, allowed: false, reason, meta: { ...(data.meta || {}), abstain: true } });
  }

  toJSON() {
    return {
      allowed: this.allowed,
      reason: this.reason,
      ability: this.ability,
      source: this.source,
      matched: this.matched ? { name: this.matched.name, effect: this.matched.effect, source: this.matched.source } : null,
      meta: this.meta,
      at: this.at,
    };
  }
}

export default AccessDecision;

```

---

**File**: src/access/AccessError.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class AccessError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = options.code || 'ACCESS_ERROR';
    this.status = options.status || 500;
    this.details = options.details || null;
    this.cause = options.cause;
  }
}

export class AccessDeniedError extends AccessError {
  constructor(message = 'This action is unauthorized.', options = {}) {
    super(message, { code: 'ACCESS_DENIED', status: 403, ...options });
  }
}

export class AccessConfigurationError extends AccessError {
  constructor(message, options = {}) {
    super(message, { code: 'ACCESS_CONFIGURATION_ERROR', status: 500, ...options });
  }
}

export class AccessInputError extends AccessError {
  constructor(message, options = {}) {
    super(message, { code: 'ACCESS_INPUT_ERROR', status: 422, ...options });
  }
}

```

---

**File**: src/access/AccessManager.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { performance } from 'node:perf_hooks';
import AccessContext from './AccessContext.js';
import AccessDecision from './AccessDecision.js';
import AccessResponse from './AccessResponse.js';
import { AccessDeniedError } from './AccessError.js';
import { modelId, normalizeGuard, normalizePermissionName, normalizeRoleName } from './support/normalize.js';

async function evaluateCondition(condition, { user, subject, context, ability }) {
  if (!condition) return true;
  if (typeof condition === 'function') return (await condition({ user, subject, context, ability })) === true;
  if (Array.isArray(condition)) {
    for (const entry of condition) if (!(await evaluateCondition(entry, { user, subject, context, ability }))) return false;
    return true;
  }
  if (typeof condition !== 'object') return false;

  if (condition.owner === true || condition.ownerOnly === true) {
    const owner = subject?.user_id ?? subject?.userId ?? subject?.owner_id ?? subject?.ownerId ?? subject?.get?.('user_id') ?? subject?.get?.('owner_id');
    if (String(owner ?? '') !== String(modelId(user) ?? '')) return false;
  }

  if (condition.tenant === true || condition.tenantMatch === true) {
    const tenant = subject?.tenant_id ?? subject?.tenantId ?? subject?.get?.('tenant_id');
    if (String(tenant ?? '') !== String(context.tenantId ?? '')) return false;
  }

  if (condition.env && ![].concat(condition.env).includes(process.env.APP_ENV || process.env.NODE_ENV || 'development')) return false;
  if (condition.method && ![].concat(condition.method).map((m) => String(m).toUpperCase()).includes(String(context.method || '').toUpperCase())) return false;
  if (condition.pathPrefix && !String(context.path || '').startsWith(String(condition.pathPrefix))) return false;
  if (condition.after && Date.now() < new Date(condition.after).getTime()) return false;
  if (condition.before && Date.now() > new Date(condition.before).getTime()) return false;
  return true;
}

class ScopedAccess {
  constructor(manager, user, context = {}) {
    this.manager = manager;
    this.user = user;
    this.context = context;
  }
  guard(guard) { return new ScopedAccess(this.manager, this.user, { ...this.context, guard }); }
  tenant(tenantId) { return new ScopedAccess(this.manager, this.user, { ...this.context, tenantId }); }
  team(teamId) { return new ScopedAccess(this.manager, this.user, { ...this.context, teamId }); }
  contextWith(context) { return new ScopedAccess(this.manager, this.user, { ...this.context, ...context }); }
  can(ability, subject = null, context = {}) { return this.manager.can(this.user, ability, subject, { ...this.context, ...context }); }
  inspect(ability, subject = null, context = {}) { return this.manager.inspect(this.user, ability, subject, { ...this.context, ...context }); }
  authorize(ability, subject = null, context = {}) { return this.manager.authorize(this.user, ability, subject, { ...this.context, ...context }); }
}

class RoleBuilder {
  constructor(manager, name, options = {}) { this.manager = manager; this.name = normalizeRoleName(name); this.options = options; }
  async create(extra = {}) { return this.manager.roles.create({ name: this.name, ...this.options, ...extra }); }
  async allow(permission, extra = {}) { const role = await this.create(); await this.manager.permissions.create({ name: permission, guard: this.options.guard || role.guard }); await this.manager.assignments.givePermissionToRole(role, permission, { ...this.options, ...extra, effect: 'allow' }); await this.manager.invalidateRole(role); return this; }
  async deny(permission, extra = {}) { const role = await this.create(); await this.manager.permissions.create({ name: permission, guard: this.options.guard || role.guard }); await this.manager.assignments.givePermissionToRole(role, permission, { ...this.options, ...extra, effect: 'deny' }); await this.manager.invalidateRole(role); return this; }
  async givePermissionTo(permission, extra = {}) { return this.allow(permission, extra); }
}

class PermissionBuilder {
  constructor(manager, name, options = {}) { this.manager = manager; this.data = { name: normalizePermissionName(name), ...options }; }
  group(group) { this.data.group = group; return this; }
  description(description) { this.data.description = description; return this; }
  tag(tag) { this.data.tags = Array.from(new Set([...(this.data.tags || []), tag])); return this; }
  metadata(metadata) { this.data.metadata = { ...(this.data.metadata || {}), ...(metadata || {}) }; return this; }
  conditions(conditions) { this.data.conditions = conditions; return this; }
  async save() { return this.manager.permissions.create(this.data); }
  then(resolve, reject) { return this.save().then(resolve, reject); }
}

export class AccessManager {
  constructor(config = {}, deps = {}) {
    this.config = config || {};
    this.deps = deps || {};
    this.roles = deps.roles;
    this.permissions = deps.permissions;
    this.assignments = deps.assignments;
    this.resolver = deps.resolver;
    this.matcher = deps.matcher;
    this.hierarchy = deps.hierarchy;
    this.cache = deps.cache;
    this.audit = deps.audit;
    this.metrics = deps.metrics;
    this.policies = deps.policies;
    this.gateIntegrated = false;
  }

  for(user, context = {}) { return new ScopedAccess(this, user, context); }
  role(name, options = {}) { return new RoleBuilder(this, name, { guard: options.guard || this.config.defaults?.guard || 'web', ...options }); }
  permission(name, options = {}) { return new PermissionBuilder(this, name, { guard: options.guard || this.config.defaults?.guard || 'web', ...options }); }
  policy(model, Policy) { this.policies.register(model, Policy); return this; }

  async can(user, ability, subject = null, context = {}) {
    const decision = await this.inspect(user, ability, subject, context);
    return decision.allowed;
  }

  async cannot(user, ability, subject = null, context = {}) { return !(await this.can(user, ability, subject, context)); }

  async authorize(user, ability, subject = null, context = {}) {
    const decision = await this.inspect(user, ability, subject, context);
    if (decision.allowed) return true;
    throw new AccessDeniedError('This action is unauthorized.', { details: decision.toJSON() });
  }

  async response(user, ability, subject = null, context = {}) {
    return AccessResponse.from(await this.inspect(user, ability, subject, context));
  }

  async inspect(user, ability, subject = null, inputContext = {}) {
    const started = performance.now();
    const normalizedAbility = normalizePermissionName(ability);
    const context = AccessContext.from(inputContext, {
      user,
      actor: user,
      guard: normalizeGuard(inputContext.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
    });

    try {
      if (!user) return await this._finish(AccessDecision.deny('guest', { ability: normalizedAbility, user, subject, context }), started);

      const superDecision = await this._superAdmin(user, normalizedAbility, subject, context);
      if (superDecision) return await this._finish(superDecision, started);

      const map = await this.resolver.resolve(user, context);
      const denied = await this._matchedAllowed(map, normalizedAbility, 'deny', user, subject, context);
      if (denied) return await this._finish(AccessDecision.deny('explicit_deny', { ability: normalizedAbility, user, subject, context, source: denied.source || 'permission', matched: denied }), started);

      const allowed = await this._matchedAllowed(map, normalizedAbility, 'allow', user, subject, context);
      if (allowed) return await this._finish(AccessDecision.allow('permission_allowed', { ability: normalizedAbility, user, subject, context, source: allowed.source || 'permission', matched: allowed }), started);

      const policy = await this.policies.inspect(user, normalizedAbility, subject, context);
      if (policy) {
        return await this._finish(policy.allowed
          ? AccessDecision.allow('policy_allowed', { ability: normalizedAbility, user, subject, context, source: policy.source })
          : AccessDecision.deny('policy_denied', { ability: normalizedAbility, user, subject, context, source: policy.source }), started);
      }

      return await this._finish(AccessDecision.deny('unknown_permission', { ability: normalizedAbility, user, subject, context }), started);
    } catch (error) {
      this.metrics?.inc?.('errors_total', { code: error?.code || error?.name || 'error' });
      throw error;
    }
  }

  async gateInspect(user, ability, subject = null, context = {}) {
    const decision = await this.inspect(user, ability, subject, { ...context, gate: true });
    return decision.reason === 'unknown_permission' ? undefined : decision.allowed;
  }

  async assignRole(user, role, options = {}) { const out = await this.assignments.assignRole(user, role, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:role:assigned', { target: user, new_value: role }, AccessContext.from(options)); return out; }
  async removeRole(user, role, options = {}) { const out = await this.assignments.removeRole(user, role, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:role:removed', { target: user, old_value: role }, AccessContext.from(options)); return out; }
  async syncRoles(user, roles, options = {}) { const out = await this.assignments.syncRoles(user, roles, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:role:synced', { target: user, new_value: roles }, AccessContext.from(options)); return out; }
  async givePermissionTo(user, permission, options = {}) { const out = await this.assignments.givePermissionTo(user, permission, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:permission:granted', { target: user, new_value: permission }, AccessContext.from(options)); return out; }
  async revokePermissionTo(user, permission, options = {}) { const out = await this.assignments.revokePermissionTo(user, permission, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:permission:revoked', { target: user, old_value: permission }, AccessContext.from(options)); return out; }
  async syncPermissions(user, permissions, options = {}) { const out = await this.assignments.syncPermissions(user, permissions, options); await this.invalidateUser(user, options); await this.audit?.record?.('access:permission:synced', { target: user, new_value: permissions }, AccessContext.from(options)); return out; }

  async hasRole(user, role, options = {}) { const rows = await this.assignments.rolesForModel(user, { ...options, guard: options.guard || this.config.defaults?.guard || 'web' }); return this.hierarchy.has(rows.map((r) => r.role_name), role); }
  async hasAnyRole(user, roles, options = {}) { for (const role of roles) if (await this.hasRole(user, role, options)) return true; return false; }
  async hasAllRoles(user, roles, options = {}) { for (const role of roles) if (!(await this.hasRole(user, role, options))) return false; return true; }
  async getAllPermissions(user, options = {}) { const map = await this.resolver.resolve(user, { ...options, guard: options.guard || this.config.defaults?.guard || 'web' }); return Array.from(new Set([...map.allowExact.keys(), ...map.allowWildcards.map((r) => r.name)])); }
  async hasPermissionTo(user, permission, options = {}) { return this.can(user, permission, null, options); }

  extendUser(UserClass) {
    const manager = this;
    const methods = {
      assignRole(role, options) { return manager.assignRole(this, role, options); },
      removeRole(role, options) { return manager.removeRole(this, role, options); },
      syncRoles(roles, options) { return manager.syncRoles(this, roles, options); },
      hasRole(role, options) { return manager.hasRole(this, role, options); },
      hasAnyRole(roles, options) { return manager.hasAnyRole(this, roles, options); },
      hasAllRoles(roles, options) { return manager.hasAllRoles(this, roles, options); },
      givePermissionTo(permission, options) { return manager.givePermissionTo(this, permission, options); },
      revokePermissionTo(permission, options) { return manager.revokePermissionTo(this, permission, options); },
      syncPermissions(permissions, options) { return manager.syncPermissions(this, permissions, options); },
      hasPermissionTo(permission, options) { return manager.hasPermissionTo(this, permission, options); },
      getAllPermissions(options) { return manager.getAllPermissions(this, options); },
      can(ability, subject = null, options = {}) { return manager.can(this, ability, subject, options); },
      cannot(ability, subject = null, options = {}) { return manager.cannot(this, ability, subject, options); },
      authorize(ability, subject = null, options = {}) { return manager.authorize(this, ability, subject, options); },
    };
    for (const [name, fn] of Object.entries(methods)) if (!UserClass.prototype[name]) Object.defineProperty(UserClass.prototype, name, { value: fn, configurable: true });
    return UserClass;
  }

  async syncDefaults() {
    const seed = this.config.defaultsSeed || {};
    for (const role of seed.roles || []) await this.roles.create(role);
    for (const permission of seed.permissions || []) await this.permissions.create(permission);
    for (const rp of seed.rolePermissions || []) await this.role(rp.role, { guard: rp.guard }).allow(rp.permission, rp);
    return { ok: true };
  }

  async invalidateUser(user, context = {}) { return this.cache?.bumpFor?.(user, { guard: context.guard || this.config.defaults?.guard || 'web', tenantId: context.tenantId, teamId: context.teamId }); }
  async invalidateRole(role) { await this.cache?.clear?.(); await this.audit?.record?.('access:cache:invalidated', { target: role }, null); }

  async _matchedAllowed(map, ability, effect, user, subject, context) {
    const match = this.resolver.find(map, ability, effect);
    if (match && await evaluateCondition(match.conditions, { user, subject, context, ability })) return match;
    const conditional = effect === 'deny' ? map.denyConditions : map.allowConditions;
    for (const record of conditional) {
      if (this.matcher.matches(record.name, ability) && await evaluateCondition(record.conditions, { user, subject, context, ability })) return record;
    }
    return null;
  }

  async _superAdmin(user, ability, subject, context) {
    const cfg = this.config.superAdmin || {};
    if (cfg.enabled === false) return null;
    const role = cfg.role || 'super-admin';
    const permission = cfg.permission || 'system.**';
    const hasRole = await this.hasRole(user, role, context).catch(() => false);
    const matchesPermission = this.matcher.matches(permission, ability) || permission === '*';
    if (hasRole && matchesPermission) {
      const decision = AccessDecision.allow('super_admin', { ability, user, subject, context, source: 'super_admin' });
      if (cfg.audit !== false) await this.audit?.decision?.(decision);
      return decision;
    }
    return null;
  }

  async _finish(decision, started) {
    const elapsed = performance.now() - started;
    this.metrics?.decision?.(decision);
    this.metrics?.timing?.('check_duration_ms', elapsed, { reason: decision.reason });
    if (elapsed > (this.config.metrics?.slowMs || 20)) this.metrics?.inc?.('slow_checks_total', { reason: decision.reason });
    await this.audit?.decision?.(decision);
    return decision;
  }
}

export default AccessManager;

```

---

**File**: src/access/AccessMetrics.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class AccessMetrics {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.prefix = options.prefix || 'rawnode_access';
    this.historyLimit = Number(options.historyLimit || 512);
    this.counters = new Map();
    this.timings = new Map();
    this.history = [];
  }

  inc(name, labels = {}, by = 1) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    this.counters.set(key, (this.counters.get(key) || 0) + by);
  }

  timing(name, ms, labels = {}) {
    if (!this.enabled) return;
    const key = this._key(name, labels);
    const rec = this.timings.get(key) || { count: 0, total: 0, max: 0 };
    rec.count++;
    rec.total += ms;
    rec.max = Math.max(rec.max, ms);
    this.timings.set(key, rec);
    this.history.push({ name, ms, labels, at: Date.now() });
    if (this.history.length > this.historyLimit) this.history.shift();
  }

  decision(decision) {
    this.inc('checks_total', { guard: decision?.context?.guard || 'unknown' });
    this.inc(decision?.allowed ? 'allowed_total' : 'denied_total', { reason: decision?.reason || 'unknown' });
  }

  cache(hit) {
    this.inc(hit ? 'cache_hits_total' : 'cache_misses_total');
  }

  snapshot() {
    return {
      counters: Object.fromEntries(this.counters),
      timings: Object.fromEntries(this.timings),
      history: this.history.slice(),
    };
  }

  prometheus() {
    const lines = [];
    for (const [key, value] of this.counters) {
      lines.push(`${this.prefix}_${key} ${value}`);
    }
    for (const [key, rec] of this.timings) {
      lines.push(`${this.prefix}_${key}_count ${rec.count}`);
      lines.push(`${this.prefix}_${key}_sum ${rec.total}`);
      lines.push(`${this.prefix}_${key}_max ${rec.max}`);
    }
    return lines.join('\n') + '\n';
  }

  _key(name, labels = {}) {
    const label = Object.entries(labels || {}).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => `${k}_${String(v).replace(/[^a-zA-Z0-9_]/g, '_')}`).join('__');
    return label ? `${name}__${label}` : name;
  }
}

export default AccessMetrics;

```

---

**File**: src/access/AccessRegistrar.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class AccessRegistrar {
  constructor(app, access, config = {}) {
    this.app = app;
    this.access = access;
    this.config = config;
  }

  registerGate() {
    const gate = this._resolve('gate') || this._resolve('auth.gate');
    if (!gate || typeof gate.before !== 'function' || this.access.gateIntegrated) return false;
    gate.before(async (user, ability, args = []) => {
      const subject = Array.isArray(args) ? args[0] : args;
      return this.access.gateInspect(user, ability, subject, { source: 'gate' });
    });
    this.access.gateIntegrated = true;
    return true;
  }

  registerPolicies(policies = {}) {
    for (const [model, Policy] of Object.entries(policies || {})) this.access.policy(model, Policy);
    return this;
  }

  async syncDefaults() {
    return this.access.syncDefaults();
  }

  _resolve(key) {
    try { return this.app?.resolve?.(key); } catch { return null; }
  }
}

export default AccessRegistrar;

```

---

**File**: src/access/AccessResponse.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { AccessDeniedError } from './AccessError.js';

export class AccessResponse {
  constructor(decision) {
    this.decision = decision;
  }

  allowed() { return this.decision?.allowed === true; }
  denied() { return !this.allowed(); }
  reason() { return this.decision?.reason || 'unknown'; }
  json() { return this.decision?.toJSON?.() || { allowed: false, reason: this.reason() }; }

  authorize(message = 'This action is unauthorized.') {
    if (this.allowed()) return true;
    throw new AccessDeniedError(message, { details: this.json() });
  }

  static from(decision) {
    return new AccessResponse(decision);
  }
}

export default AccessResponse;

```

---

**File**: src/access/AccessServiceProvider.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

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

```

---

**File**: src/access/PermissionMatcher.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { compileWildcard, isWildcardPattern } from './support/wildcard.js';
import { normalizePermissionName } from './support/normalize.js';

export class PermissionMatcher {
  constructor(options = {}) {
    this.options = options || {};
    this.compiled = new Map();
    this.aliases = new Map();
    for (const [alias, target] of Object.entries(options.aliases?.permissions || options.permissionAliases || {})) {
      this.aliases.set(normalizePermissionName(alias), normalizePermissionName(target));
    }
  }

  normalize(ability) {
    const normalized = normalizePermissionName(ability);
    return this.aliases.get(normalized) || normalized;
  }

  matches(pattern, ability) {
    const p = this.normalize(pattern);
    const a = this.normalize(ability);
    if (p === a) return true;
    if (!this.options.enabled && !this.options.wildcard?.enabled) return false;
    if (!isWildcardPattern(p)) return false;
    let compiled = this.compiled.get(p);
    if (!compiled) {
      compiled = compileWildcard(p, this.options);
      this.compiled.set(p, compiled);
    }
    return compiled.test(a);
  }

  firstMatch(records, ability, effect = null) {
    const normalized = this.normalize(ability);
    for (const record of records || []) {
      if (effect && record.effect !== effect) continue;
      if (this.matches(record.name || record.permission_name || record.permission, normalized)) return record;
    }
    return null;
  }
}

export default PermissionMatcher;

```

---

**File**: src/access/PermissionResolver.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { isWildcardPattern } from './support/wildcard.js';
import { effectOf, normalizePermissionName, normalizeRoleName } from './support/normalize.js';

export class PermissionResolver {
  constructor({ roles, permissions, assignments, cache, matcher, hierarchy, config = {}, metrics = null } = {}) {
    this.roles = roles;
    this.permissions = permissions;
    this.assignments = assignments;
    this.cache = cache;
    this.matcher = matcher;
    this.hierarchy = hierarchy;
    this.config = config;
    this.metrics = metrics;
  }

  async resolve(user, context = {}) {
    if (!user) return this.empty();
    const version = await this.cache?.versionFor?.(user.constructor?.name || 'User', user._id || user.id, context.guard, context.tenantId || '_global', context.teamId || '_global');
    const cacheKey = this.cache?.keyFor?.(user, { ...context, version });
    const cached = cacheKey ? await this.cache.get(cacheKey) : undefined;
    if (cached) return cached;

    const direct = await this.assignments.directPermissionsForModel(user, context);
    const assignedRoles = await this.assignments.rolesForModel(user, context);
    const baseRoleNames = assignedRoles.map((row) => row.role_name).filter(Boolean).map(normalizeRoleName);
    const expandedRoleNames = Array.from(this.hierarchy.expand(baseRoleNames));
    const rolePerms = await this.assignments.permissionsForRoles(expandedRoleNames, context);

    const resolved = this.compile({ direct, rolePerms, roleNames: expandedRoleNames, assignedRoles });
    if (cacheKey) await this.cache.put(cacheKey, resolved);
    return resolved;
  }

  compile({ direct = [], rolePerms = [], roleNames = [], assignedRoles = [] } = {}) {
    const out = this.empty();
    out.roleNames = roleNames;
    out.assignedRoles = assignedRoles;

    for (const row of [...direct.map((r) => ({ ...r, source: 'direct' })), ...rolePerms.map((r) => ({ ...r, source: 'role' }))]) {
      const name = normalizePermissionName(row.permission_name || row.permission || row.name);
      const effect = effectOf(row.effect);
      const record = { ...row, name, effect };
      const exactMap = effect === 'deny' ? out.denyExact : out.allowExact;
      const wildList = effect === 'deny' ? out.denyWildcards : out.allowWildcards;
      const conditional = effect === 'deny' ? out.denyConditions : out.allowConditions;

      if (row.conditions) conditional.push(record);
      if (isWildcardPattern(name)) wildList.push(record);
      else exactMap.set(name, record);
    }

    return out;
  }

  empty() {
    return {
      allowExact: new Map(),
      denyExact: new Map(),
      allowWildcards: [],
      denyWildcards: [],
      allowConditions: [],
      denyConditions: [],
      roleNames: [],
      assignedRoles: [],
    };
  }

  find(map, ability, effect = 'allow') {
    const normalized = this.matcher.normalize(ability);
    const exact = effect === 'deny' ? map.denyExact.get(normalized) : map.allowExact.get(normalized);
    if (exact) return exact;
    return this.matcher.firstMatch(effect === 'deny' ? map.denyWildcards : map.allowWildcards, normalized, effect);
  }
}

export default PermissionResolver;

```

---

**File**: src/access/RoleHierarchy.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { normalizeRoleName } from './support/normalize.js';

export class RoleHierarchy {
  constructor(map = {}) {
    this.map = new Map();
    this.set(map);
  }

  set(map = {}) {
    this.map.clear();
    for (const [role, parents] of Object.entries(map || {})) {
      this.map.set(normalizeRoleName(role), (Array.isArray(parents) ? parents : [parents]).filter(Boolean).map(normalizeRoleName));
    }
    return this;
  }

  add(role, inherits = []) {
    const name = normalizeRoleName(role);
    const current = new Set(this.map.get(name) || []);
    for (const parent of Array.isArray(inherits) ? inherits : [inherits]) current.add(normalizeRoleName(parent));
    this.map.set(name, Array.from(current));
    return this;
  }

  expand(roles = []) {
    const out = new Set();
    const queue = (Array.isArray(roles) ? roles : [roles]).filter(Boolean).map(normalizeRoleName);
    while (queue.length) {
      const role = queue.shift();
      if (out.has(role)) continue;
      out.add(role);
      for (const parent of this.map.get(role) || []) {
        if (!out.has(parent)) queue.push(parent);
      }
    }
    return out;
  }

  has(roles, expected) {
    return this.expand(roles).has(normalizeRoleName(expected));
  }
}

export default RoleHierarchy;

```

---

**File**: src/access/console/AccessCacheClearCommand.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class AccessCacheClearCommand {
  constructor(app) { this.app = app; this.signature = 'access:cache-clear'; this.description = 'Clear RawNode Access permission cache.'; }
  async handle() {
    await this.app.resolve('access.cache').clear();
    console.log(JSON.stringify({ ok: true, cleared: true }, null, 2));
    return 0;
  }
}

export default AccessCacheClearCommand;

```

---

**File**: src/access/console/AccessDoctorCommand.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

function has(app, key) { try { return !!(app?.has?.(key) || app?.container?.has?.(key)); } catch { return false; } }
function resolve(app, key, fallback = null) { try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; } }

export class AccessDoctorCommand {
  constructor(app) { this.app = app; this.signature = 'access:doctor'; this.description = 'Diagnose RawNode Access configuration, schema, cache, and bindings.'; }
  async handle({ prometheus = false } = {}) {
    const access = resolve(this.app, 'access');
    const metrics = resolve(this.app, 'access.metrics');
    const result = {
      ok: !!access,
      services: {
        access: has(this.app, 'access'),
        auth: has(this.app, 'auth'),
        gate: has(this.app, 'gate'),
        db: !!(resolve(this.app, 'db') || resolve(this.app, 'database') || resolve(this.app, 'rawmongo')),
        cache: has(this.app, 'cache'),
        events: has(this.app, 'events'),
      },
      config: resolve(this.app, 'access.config'),
      metrics: metrics?.snapshot?.() || {},
    };
    console.log(prometheus && metrics?.prometheus ? metrics.prometheus() : JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

export default AccessDoctorCommand;

```

---

**File**: src/access/console/AccessSyncCommand.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class AccessSyncCommand {
  constructor(app) { this.app = app; this.signature = 'access:sync'; this.description = 'Sync RawNode Access default roles and permissions from config.'; }
  async handle() {
    const result = await this.app.resolve('access').syncDefaults();
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
}

export default AccessSyncCommand;

```

---

**File**: src/access/console/MakePermissionCommand.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class MakePermissionCommand {
  constructor(app) { this.app = app; this.signature = 'access:permission'; this.description = 'Create an Access permission. Usage: access:permission posts.create --guard=web'; }
  async handle(nameOrOptions = {}, maybeOptions = {}) {
    const name = typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions.name || nameOrOptions.permission);
    const options = typeof nameOrOptions === 'string' ? maybeOptions : nameOrOptions;
    if (!name) throw new Error('Permission name is required.');
    const permission = await this.app.resolve('access.permissions').create({ name, guard: options.guard, tenantId: options.tenant, teamId: options.team, group: options.group, description: options.description, system: options.system === true });
    console.log(JSON.stringify(permission, null, 2));
    return 0;
  }
}

export default MakePermissionCommand;

```

---

**File**: src/access/console/MakeRoleCommand.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export class MakeRoleCommand {
  constructor(app) { this.app = app; this.signature = 'access:role'; this.description = 'Create an Access role. Usage: access:role admin --guard=web'; }
  async handle(nameOrOptions = {}, maybeOptions = {}) {
    const name = typeof nameOrOptions === 'string' ? nameOrOptions : (nameOrOptions.name || nameOrOptions.role);
    const options = typeof nameOrOptions === 'string' ? maybeOptions : nameOrOptions;
    if (!name) throw new Error('Role name is required.');
    const role = await this.app.resolve('access.roles').create({ name, guard: options.guard, tenantId: options.tenant, teamId: options.team, description: options.description, system: options.system === true });
    console.log(JSON.stringify(role, null, 2));
    return 0;
  }
}

export default MakeRoleCommand;

```

---

**File**: src/access/index.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export { AccessManager } from './AccessManager.js';
export { AccessServiceProvider } from './AccessServiceProvider.js';
export { AccessRegistrar } from './AccessRegistrar.js';
export { PermissionResolver } from './PermissionResolver.js';
export { PermissionMatcher } from './PermissionMatcher.js';
export { RoleHierarchy } from './RoleHierarchy.js';
export { AccessDecision } from './AccessDecision.js';
export { AccessResponse } from './AccessResponse.js';
export { AccessAudit } from './AccessAudit.js';
export { AccessMetrics } from './AccessMetrics.js';
export { AccessCache } from './AccessCache.js';
export { AccessContext } from './AccessContext.js';
export { AccessError, AccessDeniedError, AccessConfigurationError, AccessInputError } from './AccessError.js';

export { Role } from './models/Role.js';
export { Permission } from './models/Permission.js';
export { RoleRepository } from './repositories/RoleRepository.js';
export { PermissionRepository } from './repositories/PermissionRepository.js';
export { AssignmentRepository } from './repositories/AssignmentRepository.js';

export { createRoleMiddleware } from './middleware/role.js';
export { createPermissionMiddleware } from './middleware/permission.js';
export { createCanMiddleware } from './middleware/can.js';
export { createCanAnyMiddleware } from './middleware/canAny.js';
export { createCanAllMiddleware } from './middleware/canAll.js';
export { PolicyRegistry } from './policies/PolicyRegistry.js';

export { HasRoles } from './support/HasRoles.js';
export { HasPermissions } from './support/HasPermissions.js';
export { Authorizable } from './support/Authorizable.js';
export * from './support/normalize.js';
export * from './support/wildcard.js';
export * from './support/decorators.js';

```

---

**File**: src/access/middleware/can.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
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

```

---

**File**: src/access/middleware/canAll.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createCanAllMiddleware(access, abilities) {
  const required = parsePipeList(abilities);
  return async function accessCanAllMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    for (const ability of required) {
      const decision = await access.inspect(user, ability, null, context);
      if (!decision.allowed) {
        req.access = { ...(req.access || {}), decision: decision.toJSON() };
        return deny(req, res, decision, access.config?.middleware || {});
      }
    }
    req.access = { ...(req.access || {}), decision: AccessDecision.allow('can_all_allowed', { user, context, meta: { abilities: required } }).toJSON() };
    return next();
  };
}

export default createCanAllMiddleware;

```

---

**File**: src/access/middleware/canAny.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createCanAnyMiddleware(access, abilities) {
  const required = parsePipeList(abilities);
  return async function accessCanAnyMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    for (const ability of required) {
      const decision = await access.inspect(user, ability, null, context);
      if (decision.allowed) {
        req.access = { ...(req.access || {}), decision: decision.toJSON() };
        return next();
      }
    }
    const decision = AccessDecision.deny('can_any_failed', { user, context, meta: { abilities: required } });
    req.access = { ...(req.access || {}), decision: decision.toJSON() };
    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createCanAnyMiddleware;

```

---

**File**: src/access/middleware/permission.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createPermissionMiddleware(access, permissions) {
  const required = parsePipeList(permissions);
  return async function accessPermissionMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    for (const permission of required) {
      const decision = await access.inspect(user, permission, null, context);
      if (decision.allowed) {
        req.access = { ...(req.access || {}), decision: decision.toJSON() };
        return next();
      }
    }
    const decision = AccessDecision.deny('missing_permission', { user, context, meta: { permissions: required } });
    req.access = { ...(req.access || {}), decision: decision.toJSON() };
    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createPermissionMiddleware;

```

---

**File**: src/access/middleware/role.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { AccessContext } from '../AccessContext.js';
import { parsePipeList } from '../support/normalize.js';
import { deny, resolveUser } from './can.js';
import AccessDecision from '../AccessDecision.js';

export function createRoleMiddleware(access, roles) {
  const required = parsePipeList(roles);
  return async function accessRoleMiddleware(req, res, next) {
    const user = await resolveUser(req, access?.deps?.auth?.() || req?.authManager || null);
    const context = AccessContext.fromRequest(req);
    const allowed = user && await access.hasAnyRole(user, required, context);
    const decision = allowed
      ? AccessDecision.allow('role_allowed', { user, context, meta: { roles: required } })
      : AccessDecision.deny('missing_role', { user, context, meta: { roles: required } });
    req.access = { ...(req.access || {}), decision: decision.toJSON() };
    if (allowed) return next();
    return deny(req, res, decision, access.config?.middleware || {});
  };
}

export default createRoleMiddleware;

```

---

**File**: src/access/models/Permission.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Model } from '#rawmongo';
import { normalizePermissionName } from '../support/normalize.js';

export class Permission extends Model {
  static timestamps = true;
  static strict = false;
  static softDeletes = true;

  static get collectionName() { return 'permissions'; }

  static get schema() {
    return {
      name: { type: String, required: true, trim: true, lowercase: true },
      slug: { type: String, required: true, trim: true, lowercase: true },
      guard: { type: String, required: true, default: 'web' },
      tenant_id: { type: String, default: null },
      team_id: { type: String, default: null },
      description: { type: String, default: '' },
      group: { type: String, default: null },
      tags: { type: Array, default: [] },
      metadata: { type: Object, default: {} },
      conditions: { type: Object, default: null },
      system: { type: Boolean, default: false },
      starts_at: { type: Date, default: null },
      expires_at: { type: Date, default: null },
      deleted_at: { type: Date, default: null },
    };
  }

  static findByName(name, guard = 'web', scope = {}) {
    return this.query()
      .where('name', normalizePermissionName(name))
      .where('guard', guard)
      .where('tenant_id', scope.tenant_id ?? scope.tenantId ?? null)
      .where('team_id', scope.team_id ?? scope.teamId ?? null)
      .first();
  }
}

Model.register(Permission);
export default Permission;

```

---

**File**: src/access/models/Role.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Model } from '#rawmongo';
import { normalizeRoleName } from '../support/normalize.js';

export class Role extends Model {
  static timestamps = true;
  static strict = false;
  static softDeletes = true;

  static get collectionName() { return 'roles'; }

  static get schema() {
    return {
      name: { type: String, required: true, trim: true, lowercase: true },
      slug: { type: String, required: true, trim: true, lowercase: true },
      guard: { type: String, required: true, default: 'web' },
      tenant_id: { type: String, default: null },
      team_id: { type: String, default: null },
      description: { type: String, default: '' },
      parents: { type: Array, default: [] },
      metadata: { type: Object, default: {} },
      system: { type: Boolean, default: false },
      starts_at: { type: Date, default: null },
      expires_at: { type: Date, default: null },
      deleted_at: { type: Date, default: null },
    };
  }

  static findByName(name, guard = 'web', scope = {}) {
    return this.query()
      .where('name', normalizeRoleName(name))
      .where('guard', guard)
      .where('tenant_id', scope.tenant_id ?? scope.tenantId ?? null)
      .where('team_id', scope.team_id ?? scope.teamId ?? null)
      .first();
  }

  async givePermissionTo(permission, options = {}) {
    const access = options.access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    await access.permissions.create({ name: permission, guard: options.guard || this.get?.('guard') || this.guard || 'web' });
    await access.assignments.givePermissionToRole(this, permission, { ...options, guard: options.guard || this.get?.('guard') || this.guard || 'web' });
    await access.invalidateRole(this);
    return this;
  }

  async revokePermissionTo(permission, options = {}) {
    const access = options.access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    await access.assignments.revokePermissionFromRole(this, permission, options);
    await access.invalidateRole(this);
    return this;
  }
}

Model.register(Role);
export default Role;

```

---

**File**: src/access/policies/PolicyRegistry.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

function policyKey(modelOrClass) {
  if (typeof modelOrClass === 'string') return modelOrClass;
  if (typeof modelOrClass === 'function') return modelOrClass.name;
  return modelOrClass?.constructor?.name || null;
}

function methodForAbility(ability) {
  const parts = String(ability || '').split(/[.:]/).filter(Boolean);
  const last = parts[parts.length - 1] || ability;
  return last.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

export class PolicyRegistry {
  constructor(app = null) {
    this.app = app;
    this.policies = new Map();
  }

  register(modelOrClass, Policy) {
    const key = policyKey(modelOrClass);
    if (!key) throw new Error('Access.policy(model, policy): model key could not be determined.');
    this.policies.set(key, Policy);
    return this;
  }

  get(modelOrClass) {
    const key = policyKey(modelOrClass);
    const Policy = key ? this.policies.get(key) : null;
    if (!Policy) return null;
    if (typeof Policy === 'function') return new Policy(this.app);
    return Policy;
  }

  async inspect(user, ability, subject, context = {}) {
    const policy = this.get(subject);
    if (!policy) return null;

    const before = typeof policy.before === 'function' ? await policy.before(user, ability, subject, context) : undefined;
    if (before !== undefined && before !== null) return { allowed: before === true, source: 'policy.before' };

    const method = methodForAbility(ability);
    let result;
    if (typeof policy[method] === 'function') result = await policy[method](user, subject, context);
    else if (typeof policy.can === 'function') result = await policy.can(user, ability, subject, context);
    else return null;

    const after = typeof policy.after === 'function' ? await policy.after(user, ability, subject, result, context) : undefined;
    if (after !== undefined && after !== null) return { allowed: after === true, source: 'policy.after' };
    return { allowed: result === true || result?.allowed === true, source: `policy.${method}` };
  }
}

export default PolicyRegistry;

```

---

**File**: src/access/repositories/AssignmentRepository.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import BaseRepository from './BaseRepository.js';
import { effectOf, isActiveWindow, modelId, modelType, normalizeGuard, normalizeNullableId, normalizePermissionName, normalizeRoleName, sanitizeObject, scopeMatches } from '../support/normalize.js';

export class AssignmentRepository {
  constructor({ app = null, db = null, config = {}, logger = console } = {}) {
    this.app = app;
    this.db = db;
    this.config = config;
    this.logger = logger;
    const collections = config.collections || {};
    this.modelRoles = new BaseRepository({ app, db, logger, collection: collections.modelRoles || 'model_roles' });
    this.modelPermissions = new BaseRepository({ app, db, logger, collection: collections.modelPermissions || 'model_permissions' });
    this.rolePermissions = new BaseRepository({ app, db, logger, collection: collections.rolePermissions || 'role_permissions' });
  }

  identity(model, options = {}) {
    const id = normalizeNullableId(options.modelId ?? modelId(model));
    if (!id) throw new Error('Access assignment target must have an id or _id.');
    return {
      model_type: options.modelType || modelType(model, this.config.defaults?.modelType || 'User'),
      model_id: id,
    };
  }

  scope(options = {}) {
    return {
      guard: normalizeGuard(options.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      tenant_id: normalizeNullableId(options.tenant_id ?? options.tenantId),
      team_id: normalizeNullableId(options.team_id ?? options.teamId),
    };
  }

  async assignRole(model, role, options = {}) {
    const doc = sanitizeObject({
      ...this.identity(model, options),
      ...this.scope(options),
      role_id: normalizeNullableId(options.role_id ?? role?._id ?? role?.id),
      role_name: normalizeRoleName(role?.name || role),
      starts_at: options.starts_at || null,
      expires_at: options.expires_at || null,
      metadata: options.metadata || {},
      deleted_at: null,
    });
    const existing = await this.modelRoles.first({ ...this.identity(model, options), ...this.scope(options), role_name: doc.role_name, deleted_at: null });
    if (existing) return existing;
    const inserted = await this.modelRoles.insert(doc);
    return inserted;
  }

  async removeRole(model, role, options = {}) {
    return this.modelRoles.archive({ ...this.identity(model, options), ...this.scope(options), role_name: normalizeRoleName(role?.name || role), deleted_at: null });
  }

  async syncRoles(model, roles = [], options = {}) {
    await this.modelRoles.archive({ ...this.identity(model, options), ...this.scope(options), deleted_at: null });
    const out = [];
    for (const role of roles) out.push(await this.assignRole(model, role, options));
    return out;
  }

  async rolesForModel(model, context = {}) {
    const now = new Date();
    const rows = await this.modelRoles.find({ ...this.identity(model, context), guard: normalizeGuard(context.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards), deleted_at: null });
    return rows.filter((row) => isActiveWindow(row, now) && scopeMatches(row, context, this.config));
  }

  async givePermissionTo(model, permission, options = {}) {
    const doc = sanitizeObject({
      ...this.identity(model, options),
      ...this.scope(options),
      permission_id: normalizeNullableId(options.permission_id ?? permission?._id ?? permission?.id),
      permission_name: normalizePermissionName(permission?.name || permission),
      effect: effectOf(options.effect, 'allow'),
      conditions: options.conditions || null,
      starts_at: options.starts_at || null,
      expires_at: options.expires_at || null,
      metadata: options.metadata || {},
      deleted_at: null,
    });
    const existing = await this.modelPermissions.first({ ...this.identity(model, options), ...this.scope(options), permission_name: doc.permission_name, effect: doc.effect, deleted_at: null });
    if (existing) return existing;
    return this.modelPermissions.insert(doc);
  }

  async revokePermissionTo(model, permission, options = {}) {
    return this.modelPermissions.archive({ ...this.identity(model, options), ...this.scope(options), permission_name: normalizePermissionName(permission?.name || permission), deleted_at: null });
  }

  async syncPermissions(model, permissions = [], options = {}) {
    await this.modelPermissions.archive({ ...this.identity(model, options), ...this.scope(options), deleted_at: null });
    const out = [];
    for (const permission of permissions) out.push(await this.givePermissionTo(model, permission, options));
    return out;
  }

  async directPermissionsForModel(model, context = {}) {
    const now = new Date();
    const rows = await this.modelPermissions.find({ ...this.identity(model, context), guard: normalizeGuard(context.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards), deleted_at: null });
    return rows.filter((row) => isActiveWindow(row, now) && scopeMatches(row, context, this.config));
  }

  async givePermissionToRole(role, permission, options = {}) {
    const roleName = normalizeRoleName(role?.name || role);
    const doc = sanitizeObject({
      ...this.scope(options),
      role_id: normalizeNullableId(options.role_id ?? role?._id ?? role?.id),
      role_name: roleName,
      permission_id: normalizeNullableId(options.permission_id ?? permission?._id ?? permission?.id),
      permission_name: normalizePermissionName(permission?.name || permission),
      effect: effectOf(options.effect, 'allow'),
      conditions: options.conditions || null,
      starts_at: options.starts_at || null,
      expires_at: options.expires_at || null,
      metadata: options.metadata || {},
      deleted_at: null,
    });
    const existing = await this.rolePermissions.first({ role_name: roleName, ...this.scope(options), permission_name: doc.permission_name, effect: doc.effect, deleted_at: null });
    if (existing) return existing;
    return this.rolePermissions.insert(doc);
  }

  async revokePermissionFromRole(role, permission, options = {}) {
    return this.rolePermissions.archive({ role_name: normalizeRoleName(role?.name || role), ...this.scope(options), permission_name: normalizePermissionName(permission?.name || permission), deleted_at: null });
  }

  async permissionsForRoles(roleNames = [], context = {}) {
    const normalized = (Array.isArray(roleNames) ? roleNames : [roleNames]).filter(Boolean).map(normalizeRoleName);
    if (!normalized.length) return [];
    const now = new Date();
    const rows = await this.rolePermissions.find({ role_name: { $in: normalized }, guard: normalizeGuard(context.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards), deleted_at: null });
    return rows.filter((row) => isActiveWindow(row, now) && scopeMatches(row, context, this.config));
  }
}

export default AssignmentRepository;

```

---

**File**: src/access/repositories/BaseRepository.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Mongo } from '#rawmongo';
import { sanitizeObject } from '../support/normalize.js';

export async function toArray(result) {
  const awaited = await result;
  if (!awaited) return [];
  if (Array.isArray(awaited)) return awaited;
  if (typeof awaited.toArray === 'function') return awaited.toArray();
  if (typeof awaited.all === 'function') return awaited.all();
  if (typeof awaited.get === 'function') return awaited.get();
  if (Symbol.asyncIterator in Object(awaited)) {
    const out = [];
    for await (const row of awaited) out.push(row);
    return out;
  }
  return [];
}

export class BaseRepository {
  constructor({ app = null, db = null, collection, logger = console } = {}) {
    this.app = app;
    this.dbResolver = db;
    this.collectionName = collection;
    this.logger = logger || console;
  }

  db() {
    if (typeof this.dbResolver === 'function') return this.dbResolver();
    if (this.dbResolver) return this.dbResolver;
    try { return this.app?.resolve?.('db') || this.app?.resolve?.('database') || this.app?.resolve?.('rawmongo'); } catch {}
    return null;
  }

  col() {
    const db = this.db();
    if (db?.collection) return db.collection(this.collectionName);
    return Mongo.collection(this.collectionName);
  }

  async find(filter = {}, options = {}) {
    const col = this.col();
    if (col.find) return toArray(col.find(sanitizeObject(filter), options));
    if (col.where) return toArray(col.where(filter).get());
    return [];
  }

  async first(filter = {}, options = {}) {
    const col = this.col();
    if (col.findOne) return col.findOne(sanitizeObject(filter), options);
    const rows = await this.find(filter, options);
    return rows[0] || null;
  }

  async insert(document) {
    const doc = sanitizeObject({ ...document, created_at: document.created_at || new Date(), updated_at: document.updated_at || new Date() });
    const col = this.col();
    if (col.insertOne) {
      const res = await col.insertOne(doc);
      return { ...doc, _id: res?.insertedId || doc._id };
    }
    if (col.insert) return col.insert(doc);
    throw new Error(`Collection [${this.collectionName}] cannot insert.`);
  }

  async updateOne(filter, patch, options = {}) {
    const col = this.col();
    const update = sanitizeObject({ ...patch, $set: { ...(patch.$set || {}), updated_at: new Date() } });
    if (col.updateOne) return col.updateOne(sanitizeObject(filter), update, options);
    if (col.update) return col.update(sanitizeObject(filter), update, options);
    throw new Error(`Collection [${this.collectionName}] cannot update.`);
  }

  async deleteMany(filter) {
    const col = this.col();
    if (col.deleteMany) return col.deleteMany(sanitizeObject(filter));
    if (col.remove) return col.remove(sanitizeObject(filter));
    return null;
  }

  async archive(filter) {
    return this.updateOne(filter, { $set: { deleted_at: new Date() } }, { multi: true });
  }
}

export default BaseRepository;

```

---

**File**: src/access/repositories/PermissionRepository.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import BaseRepository from './BaseRepository.js';
import { normalizeGuard, normalizeNullableId, normalizePermissionName, sanitizeObject } from '../support/normalize.js';

export class PermissionRepository extends BaseRepository {
  constructor(options = {}) {
    super({ ...options, collection: options.collection || options.config?.collections?.permissions || 'permissions' });
    this.config = options.config || {};
  }

  normalize(data = {}) {
    const guard = normalizeGuard(data.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards);
    return sanitizeObject({
      name: normalizePermissionName(data.name || data.permission),
      slug: normalizePermissionName(data.slug || data.name || data.permission),
      guard,
      tenant_id: normalizeNullableId(data.tenant_id ?? data.tenantId),
      team_id: normalizeNullableId(data.team_id ?? data.teamId),
      description: data.description || '',
      group: data.group || null,
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      metadata: data.metadata || {},
      conditions: data.conditions || null,
      system: data.system === true,
      starts_at: data.starts_at || null,
      expires_at: data.expires_at || null,
      deleted_at: data.deleted_at || null,
    });
  }

  async create(data = {}) {
    const doc = this.normalize(data);
    const existing = await this.findByName(doc.name, doc.guard, doc);
    if (existing) return existing;
    return this.insert(doc);
  }

  async findByName(name, guard = null, scope = {}) {
    return this.first({
      name: normalizePermissionName(name),
      guard: normalizeGuard(guard || scope.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      tenant_id: normalizeNullableId(scope.tenant_id ?? scope.tenantId),
      team_id: normalizeNullableId(scope.team_id ?? scope.teamId),
      deleted_at: null,
    });
  }
}

export default PermissionRepository;

```

---

**File**: src/access/repositories/RoleRepository.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import BaseRepository from './BaseRepository.js';
import { normalizeGuard, normalizeNullableId, normalizeRoleName, sanitizeObject } from '../support/normalize.js';

export class RoleRepository extends BaseRepository {
  constructor(options = {}) {
    super({ ...options, collection: options.collection || options.config?.collections?.roles || 'roles' });
    this.config = options.config || {};
  }

  normalize(data = {}) {
    const guard = normalizeGuard(data.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards);
    return sanitizeObject({
      name: normalizeRoleName(data.name || data.role),
      slug: normalizeRoleName(data.slug || data.name || data.role),
      guard,
      tenant_id: normalizeNullableId(data.tenant_id ?? data.tenantId),
      team_id: normalizeNullableId(data.team_id ?? data.teamId),
      description: data.description || '',
      parents: Array.isArray(data.parents) ? data.parents.map(normalizeRoleName) : [],
      metadata: data.metadata || {},
      system: data.system === true,
      starts_at: data.starts_at || null,
      expires_at: data.expires_at || null,
      deleted_at: data.deleted_at || null,
    });
  }

  async create(data = {}) {
    const doc = this.normalize(data);
    const existing = await this.findByName(doc.name, doc.guard, doc);
    if (existing) return existing;
    return this.insert(doc);
  }

  async findByName(name, guard = null, scope = {}) {
    return this.first({
      name: normalizeRoleName(name),
      guard: normalizeGuard(guard || scope.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      tenant_id: normalizeNullableId(scope.tenant_id ?? scope.tenantId),
      team_id: normalizeNullableId(scope.team_id ?? scope.teamId),
      deleted_at: null,
    });
  }

  async findManyByNames(names, guard = null, scope = {}) {
    const normalized = (Array.isArray(names) ? names : [names]).filter(Boolean).map(normalizeRoleName);
    if (!normalized.length) return [];
    return this.find({
      name: { $in: normalized },
      guard: normalizeGuard(guard || scope.guard || this.config.defaults?.guard || 'web', 'web', this.config.guards),
      deleted_at: null,
    });
  }
}

export default RoleRepository;

```

---

**File**: src/access/support/Authorizable.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { HasRoles } from './HasRoles.js';
import { HasPermissions } from './HasPermissions.js';

export const Authorizable = (Base) => class Authorizable extends HasPermissions(HasRoles(Base)) {
  can(ability, subject = null, options = {}) { return this.constructor.access().can(this, ability, subject, options); }
  cannot(ability, subject = null, options = {}) { return this.constructor.access().cannot(this, ability, subject, options); }
  authorize(ability, subject = null, options = {}) { return this.constructor.access().authorize(this, ability, subject, options); }
};

export default Authorizable;

```

---

**File**: src/access/support/HasPermissions.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export const HasPermissions = (Base) => class HasPermissions extends Base {
  givePermissionTo(permission, options = {}) { return this.constructor.access().givePermissionTo(this, permission, options); }
  revokePermissionTo(permission, options = {}) { return this.constructor.access().revokePermissionTo(this, permission, options); }
  syncPermissions(permissions, options = {}) { return this.constructor.access().syncPermissions(this, permissions, options); }
  hasPermissionTo(permission, options = {}) { return this.constructor.access().hasPermissionTo(this, permission, options); }
  getAllPermissions(options = {}) { return this.constructor.access().getAllPermissions(this, options); }

  static access() {
    const access = this._access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    return access;
  }

  static setAccess(access) { this._access = access; return this; }
};

export default HasPermissions;

```

---

**File**: src/access/support/HasRoles.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export const HasRoles = (Base) => class HasRoles extends Base {
  assignRole(role, options = {}) { return this.constructor.access().assignRole(this, role, options); }
  removeRole(role, options = {}) { return this.constructor.access().removeRole(this, role, options); }
  syncRoles(roles, options = {}) { return this.constructor.access().syncRoles(this, roles, options); }
  hasRole(role, options = {}) { return this.constructor.access().hasRole(this, role, options); }
  hasAnyRole(roles, options = {}) { return this.constructor.access().hasAnyRole(this, roles, options); }
  hasAllRoles(roles, options = {}) { return this.constructor.access().hasAllRoles(this, roles, options); }
  roles(options = {}) { return this.constructor.access().assignments.rolesForModel(this, options); }

  static access() {
    const access = this._access || globalThis.RawNodeAccess;
    if (!access) throw new Error('RawNode Access manager is not available.');
    return access;
  }

  static setAccess(access) { this._access = access; return this; }
};

export default HasRoles;

```

---

**File**: src/access/support/decorators.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

export function policy(model, Policy) {
  return function decorate(target) {
    target.policyModel = model;
    target.policyClass = Policy || target;
    return target;
  };
}

export function ability(name) {
  return function decorate(_target, _key, descriptor) {
    descriptor.value.ability = name;
    return descriptor;
  };
}

```

---

**File**: src/access/support/normalize.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const SAFE_NAME_RE = /^[a-z0-9_.*:{}|,/@-]+$/;
const SAFE_GUARD_RE = /^[a-z][a-z0-9_.-]*$/;

export function nowDate() {
  return new Date();
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function configGet(config, key, fallback = undefined) {
  try {
    if (config && typeof config.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}

  if (!config || typeof key !== 'string') return fallback;
  const parts = key.split('.');
  let cursor = config;
  for (const part of parts) {
    if (cursor == null) return fallback;
    cursor = cursor[part];
  }
  return cursor === undefined ? fallback : cursor;
}

export function safeResolve(app, key, fallback = null) {
  try {
    const value = app?.resolve?.(key);
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

export function safeHas(app, key) {
  try {
    if (typeof app?.has === 'function' && app.has(key)) return true;
    if (typeof app?.container?.has === 'function' && app.container.has(key)) return true;
  } catch {}
  return false;
}

export function normalizeName(value, { wildcard = false } = {}) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) throw new TypeError('Access name must be a non-empty string.');
  const normalized = raw
    .replace(/\s+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/:{2,}/g, ':')
    .replace(/^\.+|\.+$/g, '');

  if (!SAFE_NAME_RE.test(normalized)) {
    throw new TypeError(`Access name contains unsupported characters: ${value}`);
  }

  if (!wildcard && (normalized.includes('*') || normalized.includes('{') || normalized.includes('}'))) {
    throw new TypeError(`Wildcard syntax is not allowed here: ${value}`);
  }

  return normalized;
}

export function normalizeRoleName(value) {
  return normalizeName(value, { wildcard: false });
}

export function normalizePermissionName(value) {
  return normalizeName(value, { wildcard: true });
}

export function normalizeGuard(value, fallback = 'web', allowed = null) {
  const guard = String(value || fallback || 'web').trim().toLowerCase();
  if (!SAFE_GUARD_RE.test(guard)) throw new TypeError(`Invalid access guard: ${value}`);
  if (Array.isArray(allowed) && allowed.length && !allowed.includes(guard)) {
    throw new TypeError(`Access guard [${guard}] is not configured.`);
  }
  return guard;
}

export function normalizeNullableId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'object') {
    if (value._id !== undefined) return String(value._id);
    if (value.id !== undefined) return String(value.id);
  }
  return String(value);
}

export function modelId(model) {
  return normalizeNullableId(model?._id ?? model?.id ?? model?.get?.('_id') ?? model?.get?.('id'));
}

export function modelType(model, fallback = 'User') {
  if (typeof model === 'string') return model;
  return String(model?.constructor?.name || model?.model_type || model?.type || fallback || 'Model');
}

export function unique(values) {
  return Array.from(new Set((Array.isArray(values) ? values : [values]).filter((v) => v !== undefined && v !== null).map(String)));
}

export function parsePipeList(value) {
  if (Array.isArray(value)) return value.flatMap((entry) => parsePipeList(entry));
  return String(value || '').split('|').map((entry) => entry.trim()).filter(Boolean);
}

export function sanitizeObject(value, depth = 0) {
  if (depth > 12) return null;
  if (value == null) return value;
  if (Array.isArray(value)) return value.map((entry) => sanitizeObject(entry, depth + 1));
  if (!isPlainObject(value)) return value;
  const out = Object.create(null);
  for (const [key, child] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = sanitizeObject(child, depth + 1);
  }
  return out;
}

export function isActiveWindow(record, now = new Date()) {
  if (!record) return false;
  if (record.deleted_at) return false;
  const startsAt = record.starts_at ? new Date(record.starts_at) : null;
  const expiresAt = record.expires_at ? new Date(record.expires_at) : null;
  if (startsAt && startsAt.getTime() > now.getTime()) return false;
  if (expiresAt && expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export function scopeMatches(record, context = {}, config = {}) {
  const tenancy = config.tenancy || {};
  const allowGlobal = tenancy.allowGlobalFallback !== false;
  const tenant = normalizeNullableId(context.tenantId ?? context.tenant_id);
  const team = normalizeNullableId(context.teamId ?? context.team_id);
  const recordTenant = normalizeNullableId(record?.tenant_id);
  const recordTeam = normalizeNullableId(record?.team_id);

  if (recordTenant !== null && recordTenant !== tenant) return false;
  if (recordTenant === null && tenant !== null && !allowGlobal) return false;
  if (recordTeam !== null && recordTeam !== team) return false;
  if (recordTeam === null && team !== null && !allowGlobal) return false;
  return true;
}

export function effectOf(value, fallback = 'allow') {
  const effect = String(value || fallback).trim().toLowerCase();
  return effect === 'deny' ? 'deny' : 'allow';
}

export function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

```

---

**File**: src/access/support/wildcard.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { normalizePermissionName } from './normalize.js';

const REGEX_SPECIAL = /[.+^${}()|[\]\\]/g;

function escapeRegex(value) {
  return String(value).replace(REGEX_SPECIAL, '\\$&');
}

export function expandBraces(pattern) {
  const input = String(pattern || '');
  const match = /\{([^{}]+)\}/.exec(input);
  if (!match) return [input];
  const before = input.slice(0, match.index);
  const after = input.slice(match.index + match[0].length);
  const choices = match[1].split(',').map((entry) => entry.trim()).filter(Boolean);
  const out = [];
  for (const choice of choices) {
    for (const rest of expandBraces(after)) out.push(before + choice + rest);
  }
  return out;
}

export function isWildcardPattern(value) {
  const s = String(value || '');
  return s.includes('*') || s.includes('{') || s.includes('}');
}

export function compileWildcard(pattern, options = {}) {
  const delimiter = options.delimiter || '.';
  const raw = normalizePermissionName(pattern);
  const expanded = expandBraces(raw);
  const regexes = expanded.map((entry) => {
    let source = '';
    for (let i = 0; i < entry.length; i++) {
      const char = entry[i];
      if (char === '*') {
        if (entry[i + 1] === '*') {
          source += '.*';
          i++;
        } else {
          source += delimiter === '.' ? '[^.]*' : `[^${escapeRegex(delimiter)}]*`;
        }
        continue;
      }
      source += escapeRegex(char);
    }
    return new RegExp(`^${source}$`);
  });

  return Object.freeze({ pattern: raw, regexes, test: (ability) => regexes.some((re) => re.test(normalizePermissionName(ability))) });
}

export function matchWildcard(pattern, ability, options = {}) {
  return compileWildcard(pattern, options).test(ability);
}

```

---

**File**: src/support/Facades/Access.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import { Facade, createFacade } from '../Facade.js';

class AccessFacade extends Facade {
  static getAccessor() { return 'access'; }
}

export const Access = createFacade(AccessFacade);
export default Access;

```

---

**File**: tests/access/access.test.js

**Anchor**: Locate this exact block:

```js
// file does not exist
```

**Action**: Create file with:

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PermissionMatcher } from '../../src/access/PermissionMatcher.js';
import { RoleHierarchy } from '../../src/access/RoleHierarchy.js';
import { AccessManager } from '../../src/access/AccessManager.js';
import { AccessDecision } from '../../src/access/AccessDecision.js';

class FakeResolver {
  constructor(map) { this.map = map; }
  async resolve() { return this.map; }
  find(map, ability, effect) {
    const matcher = new PermissionMatcher({ enabled: true });
    const exact = effect === 'deny' ? map.denyExact.get(ability) : map.allowExact.get(ability);
    if (exact) return exact;
    const list = effect === 'deny' ? map.denyWildcards : map.allowWildcards;
    return matcher.firstMatch(list, ability, effect);
  }
}

function map({ allow = [], deny = [] } = {}) {
  return {
    allowExact: new Map(allow.filter((x) => !x.includes('*')).map((name) => [name, { name, effect: 'allow' }])),
    denyExact: new Map(deny.filter((x) => !x.includes('*')).map((name) => [name, { name, effect: 'deny' }])),
    allowWildcards: allow.filter((x) => x.includes('*')).map((name) => ({ name, effect: 'allow' })),
    denyWildcards: deny.filter((x) => x.includes('*')).map((name) => ({ name, effect: 'deny' })),
    allowConditions: [],
    denyConditions: [],
    roleNames: [],
    assignedRoles: [],
  };
}

test('wildcard matcher supports single segment, globstar, braces, and tenant patterns', () => {
  const matcher = new PermissionMatcher({ enabled: true });
  assert.equal(matcher.matches('posts.*', 'posts.create'), true);
  assert.equal(matcher.matches('posts.*', 'posts.comments.create'), false);
  assert.equal(matcher.matches('system.**', 'system.admin.users.delete'), true);
  assert.equal(matcher.matches('posts.{create,update}', 'posts.update'), true);
  assert.equal(matcher.matches('tenant:*:billing.view', 'tenant:acme:billing.view'), true);
});

test('role hierarchy expands inherited roles', () => {
  const hierarchy = new RoleHierarchy({ owner: ['admin'], admin: ['manager', 'editor'], manager: ['editor'] });
  assert.deepEqual(Array.from(hierarchy.expand(['owner'])), ['owner', 'admin', 'manager', 'editor']);
  assert.equal(hierarchy.has(['admin'], 'editor'), true);
});

test('deny overrides allow', async () => {
  const manager = new AccessManager({ defaults: { guard: 'web' }, superAdmin: { enabled: false } }, {
    resolver: new FakeResolver(map({ allow: ['posts.*'], deny: ['posts.delete'] })),
    matcher: new PermissionMatcher({ enabled: true }),
    hierarchy: new RoleHierarchy({}),
    policies: { inspect: async () => null },
    assignments: { rolesForModel: async () => [] },
    metrics: { decision() {}, timing() {}, inc() {} },
    audit: { decision: async () => null },
  });
  const user = { id: 'u1', constructor: { name: 'User' } };
  assert.equal(await manager.can(user, 'posts.create'), true);
  assert.equal(await manager.can(user, 'posts.delete'), false);
});

test('unknown permission denies by default', async () => {
  const manager = new AccessManager({ defaults: { guard: 'web' }, superAdmin: { enabled: false } }, {
    resolver: new FakeResolver(map()),
    matcher: new PermissionMatcher({ enabled: true }),
    hierarchy: new RoleHierarchy({}),
    policies: { inspect: async () => null },
    assignments: { rolesForModel: async () => [] },
    metrics: { decision() {}, timing() {}, inc() {} },
    audit: { decision: async () => null },
  });
  const decision = await manager.inspect({ id: 'u1', constructor: { name: 'User' } }, 'billing.refund');
  assert.equal(decision instanceof AccessDecision, true);
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'unknown_permission');
});

```
