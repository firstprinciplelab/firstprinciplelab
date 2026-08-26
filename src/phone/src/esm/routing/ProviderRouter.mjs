
'use strict';

import { PhoneConfigurationError } from '../errors/PhoneError.mjs';

export class MemoryStickyRoutingStore {
  constructor(options = {}) { this.ttlMs = Math.max(1000, Number(options.ttlMs || 24 * 60 * 60 * 1000)); this.maxEntries = Math.max(1, Number(options.maxEntries || 1_000_000)); this.entries = new Map(); }
  get(key) { const entry = this.entries.get(String(key)); if (!entry) return null; if (entry.expiresAt <= Date.now()) { this.entries.delete(String(key)); return null; } return entry.provider; }
  set(key, provider, ttlMs = this.ttlMs) { if (this.entries.size >= this.maxEntries && !this.entries.has(String(key))) this.entries.delete(this.entries.keys().next().value); this.entries.set(String(key), { provider, expiresAt: Date.now() + ttlMs }); }
  snapshot() { return { type: 'memory', entries: this.entries.size, maxEntries: this.maxEntries, ttlMs: this.ttlMs }; }
}

export class ProviderRouter {
  constructor(registry, options = {}) {
    this.registry = registry;
    this.strategy = options.strategy || 'ordered';
    this.defaultProvider = String(options.defaultProvider || '').toLowerCase();
    this.fallbackProviders = (options.fallbackProviders || []).map((value) => String(value).toLowerCase());
    this.weights = options.weights || {};
    this.costs = options.costs || {};
    this.tenantProviders = options.tenantProviders || {};
    this.geoRules = [...(options.geoRules || [])].sort((a, b) => String(b.prefix || '').length - String(a.prefix || '').length);
    this.resolver = typeof options.resolver === 'function' ? options.resolver : null;
    this.sticky = options.sticky?.enabled === true;
    this.stickyStore = options.sticky?.store || new MemoryStickyRoutingStore(options.sticky || {});
    this.stats = new Map();
  }

  requiredCapabilities(message) {
    const required = new Set(['sms']);
    if (message.mediaUrls?.length) required.add('mms');
    if (message.isUnicode) required.add('unicode');
    if (message.callbackUrl) required.add('receipts');
    return required;
  }

  _preferred(message) {
    if (message.provider) return [this.registry.resolveName(message.provider)];
    const custom = this.resolver?.(message, this);
    if (Array.isArray(custom) && custom.length) return custom.map((name) => this.registry.resolveName(name));
    const tenant = message.tenantId && this.tenantProviders[message.tenantId];
    if (tenant) return (Array.isArray(tenant) ? tenant : [tenant]).map((name) => this.registry.resolveName(name));
    const recipient = message.to?.[0] || '';
    const geo = this.geoRules.find((rule) => recipient.startsWith(String(rule.prefix || '')));
    if (geo?.providers?.length) return geo.providers.map((name) => this.registry.resolveName(name));
    return [];
  }

  select(message) {
    const stickyKey = this.sticky ? this._stickyKey(message) : null;
    const stickyProvider = stickyKey ? this.stickyStore.get(stickyKey) : null;
    const base = [];
    for (const name of [stickyProvider, ...this._preferred(message), this.defaultProvider, ...(message.fallbackProviders || []), ...this.fallbackProviders]) {
      const resolved = this.registry.resolveName(name);
      if (resolved && !base.includes(resolved)) base.push(resolved);
    }
    const required = this.requiredCapabilities(message);
    const capable = base.filter((name) => {
      if (!this.registry.names().includes(name)) return false;
      const provider = this.registry.get(name);
      return [...required].every((capability) => provider.supports?.(capability) !== false);
    });
    if (!capable.length) throw new PhoneConfigurationError(`No configured provider supports required capabilities: ${[...required].join(', ')}`);
    if (this.strategy === 'least-latency') return capable.sort((a, b) => this._score(a).latency - this._score(b).latency);
    if (this.strategy === 'success-rate') return capable.sort((a, b) => this._score(b).successRate - this._score(a).successRate);
    if (this.strategy === 'cost') return capable.sort((a, b) => Number(this.costs[a] ?? Infinity) - Number(this.costs[b] ?? Infinity));
    if (this.strategy === 'weighted') return this._weighted(capable);
    return capable;
  }

  _weighted(names) {
    const pool = [...names]; const output = [];
    while (pool.length) {
      const total = pool.reduce((sum, name) => sum + Math.max(0, Number(this.weights[name] ?? 1)), 0);
      let cursor = Math.random() * Math.max(total, 1); let index = 0;
      for (; index < pool.length; index++) { cursor -= Math.max(0, Number(this.weights[pool[index]] ?? 1)); if (cursor <= 0) break; }
      output.push(pool.splice(Math.min(index, pool.length - 1), 1)[0]);
    }
    return output;
  }

  record(name, success, latencyMs, message = null) {
    const key = this.registry.resolveName(name);
    const stat = this.stats.get(key) || { attempts: 0, successes: 0, failures: 0, latency: 0, successRate: 1 };
    stat.attempts += 1; if (success) stat.successes += 1; else stat.failures += 1;
    stat.latency = stat.attempts === 1 ? latencyMs : (stat.latency * 0.8 + latencyMs * 0.2);
    stat.successRate = stat.successes / stat.attempts; this.stats.set(key, stat);
    if (success && this.sticky && message) this.stickyStore.set(this._stickyKey(message), key);
  }
  _stickyKey(message) { return `${message.tenantId || 'global'}:${message.to?.[0] || ''}`; }
  _score(name) { return this.stats.get(name) || { latency: Number.MAX_SAFE_INTEGER, successRate: 1 }; }
  snapshot() { return { strategy: this.strategy, defaultProvider: this.defaultProvider, fallbackProviders: [...this.fallbackProviders], stats: Object.fromEntries(this.stats), sticky: this.sticky ? this.stickyStore.snapshot?.() : null }; }
}

export default ProviderRouter;
