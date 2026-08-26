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
