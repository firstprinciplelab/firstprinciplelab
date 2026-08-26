'use strict';

const PRESETS = Object.freeze({
  default: Object.freeze({
    store: 'app',
    scope: 'resource',
    ttl: '5m',
    swr: '1m',
    jitter: '5%',
    consistency: 'read-your-writes',
    failurePolicy: 'open',
  }),
  local: Object.freeze({
    store: 'app',
    scope: 'process',
    ttl: '1m',
    swr: null,
    l2: false,
    consistency: 'eventual',
  }),
  tiered: Object.freeze({
    store: 'app',
    scope: 'tenant',
    ttl: '10m',
    swr: '2m',
    jitter: '5%',
    l2: true,
    consistency: 'read-your-writes',
  }),
  distributed: Object.freeze({
    store: 'app',
    scope: 'distributed',
    ttl: '15m',
    swr: '5m',
    jitter: '10%',
    l2: true,
    redisRequired: true,
    consistency: 'l2-required',
    failurePolicy: 'closed',
  }),
  sensitive: Object.freeze({
    store: 'sessions',
    scope: 'user',
    ttl: '2m',
    swr: null,
    l2: true,
    redisRequired: true,
    consistency: 'write-through',
    failurePolicy: 'closed',
    requiresEncryption: true,
  }),
  readHeavy: Object.freeze({
    store: 'views',
    scope: 'resource',
    ttl: '30m',
    swr: '10m',
    jitter: '10%',
    l2: true,
    consistency: 'eventual',
    failurePolicy: 'open',
  }),
});

export class CachePresetRegistry {
  constructor(options = {}) {
    this.records = new Map(Object.entries({
      ...PRESETS,
      ...(options.presets || {}),
    }));
  }

  register(name, value, options = {}) {
    const key = String(name || '').trim();
    if (!key) throw new TypeError('Cache preset name is required.');
    if (this.records.has(key) && !options.replace) {
      throw new Error(`Duplicate cache preset: ${key}`);
    }
    this.records.set(key, Object.freeze({ ...value }));
    return this;
  }

  get(name = 'default') {
    return this.records.get(String(name)) || null;
  }

  list() {
    return Object.freeze(
      [...this.records.entries()]
        .map(([name, value]) => Object.freeze({ name, value }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  }
}

export default CachePresetRegistry;
