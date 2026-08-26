'use strict';

import { resolveService, redact } from '../support/index.js';

export class CacheRedisOperations {
  constructor(options = {}) {
    this.app = options.app || null;
  }

  client() {
    return resolveService(this.app, [
      'redis.cache',
      'redis.client',
      'redis',
    ], null);
  }

  async doctor() {
    const client = this.client();
    if (!client) {
      return Object.freeze({
        ok: false,
        enabled: false,
        available: false,
        reason: 'redis-binding-unavailable',
      });
    }
    let ping = null;
    try {
      ping = typeof client.ping === 'function'
        ? await client.ping()
        : null;
    } catch (error) {
      return Object.freeze({
        ok: false,
        enabled: true,
        available: false,
        error: {
          name: error.name,
          code: error.code || null,
          message: error.message,
        },
      });
    }
    return Object.freeze({
      ok: true,
      enabled: true,
      available: true,
      ping,
      health: redact(client.health?.() || client.snapshot?.() || null),
    });
  }

  queue() {
    const manager = resolveService(this.app, ['cache.manager'], null);
    const stores = manager?.instantiatedStores?.() || [];
    return Object.freeze({
      ok: Boolean(manager),
      stores: Object.freeze(
        stores.map((name) => {
          const store = manager.store?.(name);
          return Object.freeze({
            name,
            useRedis: store?.useRedis === true,
            l2: redact(
              store?.l2WriteBuffer?.snapshot?.()
              || store?._l2WriteBuffer?.snapshot?.()
              || null,
            ),
          });
        }),
      ),
    });
  }
}

export default CacheRedisOperations;
