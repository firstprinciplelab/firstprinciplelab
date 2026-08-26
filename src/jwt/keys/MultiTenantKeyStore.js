'use strict';

import { Buffer } from 'node:buffer';
import { splitCompactToken, parsePayload } from '../security/TokenParser.js';
import { JWTConfigurationError, KeyNotFoundError } from '../utils/errors.js';

function own(object, key) { return object != null && Object.prototype.hasOwnProperty.call(object, key); }

export class MultiTenantKeyStore {
  constructor(options = {}) {
    if (!options.tenants || typeof options.tenants !== 'object') throw new JWTConfigurationError('createMultiTenantKeyStore() requires options.tenants');
    this.tenants = options.tenants instanceof Map ? new Map(options.tenants) : new Map(Object.entries(options.tenants));
    this.defaultTenant = options.defaultTenant;
    this.maxTenantIdBytes = Number(options.maxTenantIdBytes) || 512;
    this.resolveTenant = typeof options.resolveTenant === 'function'
      ? options.resolveTenant
      : ({ payload }) => payload?.iss || payload?.tid || payload?.tenant;
  }

  async getKey(kid, header, token, context = {}) {
    let payload = null;
    try {
      const parts = splitCompactToken(token, { compatibility: context.compatibility || 'strict', limits: context.limits });
      payload = parsePayload(parts.rawPayload, { compatibility: context.compatibility || 'strict', limits: context.limits });
    } catch {
      // Verification will return the canonical token error after key routing.
    }
    const rawTenant = await this.resolveTenant({ kid, header, token, payload, context });
    const tenant = rawTenant == null || rawTenant === '' ? this.defaultTenant : String(rawTenant);
    if (!tenant || Buffer.byteLength(tenant, 'utf8') > this.maxTenantIdBytes || /[\u0000-\u001f\u007f]/.test(tenant)) {
      throw new KeyNotFoundError('No valid tenant could be resolved for token');
    }
    const store = this.tenants.get(tenant);
    if (!store) throw new KeyNotFoundError('No tenant keystore configured for token', { details: { tenantId: tenant } });
    return await resolveTenantStore(store, kid, header, token, { ...context, tenant });
  }

  async warmup(options = {}) {
    const warmed = [];
    const failed = [];
    for (const [tenant, store] of this.tenants) {
      try {
        if (typeof store?.warmup === 'function') await store.warmup(options);
        warmed.push(tenant);
      } catch (error) {
        failed.push({ tenant, error: error.message });
        if (options.failFast) throw error;
      }
    }
    return { warmed, failed };
  }

  health() {
    const tenants = {};
    let ready = true;
    for (const [name, store] of this.tenants) {
      const status = typeof store?.health === 'function' ? store.health() : { ready: true };
      tenants[name] = status;
      ready = ready && status.ready !== false;
    }
    return { ready, tenants };
  }
}

async function resolveTenantStore(store, kid, header, token, context) {
  if (typeof store === 'function') return await store(header, token, context);
  if (store instanceof Map && kid) return store.get(kid);
  if (store && typeof store === 'object') {
    if (typeof store.getKey === 'function') return await store.getKey(kid, header, token, context);
    if (kid && own(store, kid)) return store[kid];
  }
  return store;
}

export function createMultiTenantKeyStore(options = {}) { return new MultiTenantKeyStore(options); }
export default MultiTenantKeyStore;
