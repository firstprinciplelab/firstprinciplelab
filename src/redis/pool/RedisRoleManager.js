'use strict';
// src/redis/pool/RedisRoleManager.js
import { ConnectionPool } from './ConnectionPool.js';

export class RedisRoleManager {
  constructor(options = {}, factory) {
    this.options = options || {};
    this.enabled = this.options.enabled === true;
    this.factory = factory;
    this.pools = new Map();
  }

  pool(role) {
    if (!this.enabled) return null;
    const name = String(role || 'general');
    let pool = this.pools.get(name);
    if (pool) return pool;

    const config = this.options[name] || {};
    pool = new ConnectionPool({
      name,
      ...config,
      factory: () => this.factory(name, config),
    });
    this.pools.set(name, pool);
    return pool;
  }

  async acquire(role, options = {}) {
    const pool = this.pool(role);
    if (!pool) return null;
    return pool.acquire(options);
  }

  async withRole(role, handler, options = {}) {
    const pool = this.pool(role);
    if (!pool) return handler(null, null);
    return pool.withResource(handler, options);
  }

  async invalidate() {
    const pools = Array.from(this.pools.values());
    this.pools.clear();
    await Promise.allSettled(pools.map((pool) => pool.close()));
  }

  async close() {
    await this.invalidate();
  }

  snapshot() {
    return {
      enabled: this.enabled,
      pools: Object.fromEntries(Array.from(this.pools, ([name, pool]) => [name, pool.snapshot()])),
    };
  }

  health() {
    return {
      enabled: this.enabled,
      pools: Object.fromEntries(Array.from(this.pools, ([name, pool]) => [name, pool.health()])),
    };
  }
}

export default RedisRoleManager;
