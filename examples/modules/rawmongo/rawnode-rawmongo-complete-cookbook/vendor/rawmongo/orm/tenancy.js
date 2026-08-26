'use strict';

import { runMongoContext, getMongoContext } from '../context.js';
import { QueryBuilder } from './builder.js';
import { RawMongoConfigurationError } from '../errors.js';

export const TENANT_BYPASS_CAPABILITY = QueryBuilder.TENANT_BYPASS;

export function runTenantContext(tenantId, callback, options = {}) {
  if (tenantId === undefined || tenantId === null || tenantId === '') {
    throw new RawMongoConfigurationError('A non-empty tenantId is required.');
  }
  if (typeof callback !== 'function') throw new TypeError('runTenantContext(tenantId, callback) requires a callback.');
  return runMongoContext({ ...(getMongoContext() || {}), ...options, tenantId }, callback);
}

export function getTenantId(required = false) {
  const tenantId = getMongoContext()?.tenantId;
  if (required && (tenantId === undefined || tenantId === null || tenantId === '')) {
    throw new RawMongoConfigurationError('No tenant is active in the current RawMongo context.');
  }
  return tenantId ?? null;
}

export function assertTenantDocument(document, key = 'tenant_id', options = {}) {
  const tenantId = options.tenantId ?? getTenantId(options.required !== false);
  if (tenantId == null) return document;
  const current = document?.[key];
  if (current != null && String(current) !== String(tenantId) && options.capability !== TENANT_BYPASS_CAPABILITY) {
    throw new RawMongoConfigurationError(`Tenant scope violation for '${key}'.`);
  }
  document[key] = tenantId;
  return document;
}

export class TenantManager {
  constructor(options = {}) {
    this.key = options.key || 'tenant_id';
    this.clientResolver = options.clientResolver || null;
    this.databaseResolver = options.databaseResolver || ((tenantId) => options.databasePrefix ? `${options.databasePrefix}${tenantId}` : null);
    this.maxClients = Math.max(1, Number(options.maxClients || 100));
    this.idleMS = Math.max(1_000, Number(options.idleMS || 5 * 60_000));
    this.clients = new Map();
  }

  run(tenantId, callback, options = {}) { return runTenantContext(tenantId, callback, options); }
  current(required = false) { return getTenantId(required); }
  scope(query, tenantId = this.current(true)) { return query.tenant(tenantId, this.key); }
  bypass(query, capability) { return query.withoutTenantScope(capability); }

  async client(tenantId = this.current(true)) {
    const key = String(tenantId);
    const existing = this.clients.get(key);
    if (existing) { existing.lastUsedAt = Date.now(); return existing.client; }
    if (typeof this.clientResolver !== 'function') throw new RawMongoConfigurationError('TenantManager requires clientResolver for database/cluster-per-tenant mode.');
    await this._evict();
    const client = await this.clientResolver(tenantId, { database: this.databaseResolver?.(tenantId) });
    this.clients.set(key, { client, lastUsedAt: Date.now() });
    return client;
  }

  async _evict(force = false) {
    const now = Date.now();
    const entries = Array.from(this.clients.entries()).sort((a, b) => a[1].lastUsedAt - b[1].lastUsedAt);
    for (const [key, record] of entries) {
      if (!force && this.clients.size < this.maxClients && now - record.lastUsedAt < this.idleMS) continue;
      this.clients.delete(key);
      await record.client?.close?.().catch?.(() => {});
      if (!force && this.clients.size < this.maxClients) break;
    }
  }

  snapshot() {
    return Object.freeze({ key: this.key, maxClients: this.maxClients, idleMS: this.idleMS, clients: Array.from(this.clients, ([tenantId, value]) => ({ tenantId, lastUsedAt: value.lastUsedAt })) });
  }
  async close() { await this._evict(true); }
}

export const TenantContext = Object.freeze({
  run: runTenantContext,
  get: getTenantId,
  capability: TENANT_BYPASS_CAPABILITY,
});
