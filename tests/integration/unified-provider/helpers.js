'use strict';

import { EventEmitter } from 'node:events';

export class MiniApplication {
  constructor(config = {}) {
    this.environment = config.environment || 'test';
    this.rootPath = process.cwd();
    this.container = this;
    this._bindings = new Map();
    this._aliases = new Map();
    this._tags = new Map();
    this.events = new EventEmitter();
    this.events.dispatch = (...args) => this.events.emit(...args);

    this.instance('app', this);
    this.instance('config', {
      get: (key) => {
        if (key === 'unified') return config.unified || {};
        if (key === 'unifiedServer' || key === 'unified.server') return undefined;
        return undefined;
      },
    });
    this.instance('events', this.events);
    this.instance('logger', {
      debug() {}, info() {}, warn() {}, error() {}, log() {},
    });
  }

  bound(key) { return this.has(key); }
  has(key) { return this._bindings.has(key) || this._aliases.has(key); }

  instance(key, value) {
    this._bindings.set(key, { lifetime: 'instance', value, resolved: true });
    return this;
  }

  singleton(key, factory) {
    this._bindings.set(key, { lifetime: 'singleton', factory, resolved: false, value: undefined });
    return this;
  }

  transient(key, factory) {
    this._bindings.set(key, { lifetime: 'transient', factory, resolved: false, value: undefined });
    return this;
  }

  bind(key, factory, lifetime = 'transient') {
    return lifetime === 'singleton' ? this.singleton(key, factory) : this.transient(key, factory);
  }

  alias(aliasKey, originalKey) {
    this._aliases.set(aliasKey, originalKey);
    return this;
  }

  resolve(key) {
    const canonical = this._canonical(key);
    const entry = this._bindings.get(canonical);
    if (!entry) throw Object.assign(new Error(`Binding not found: ${canonical}`), { code: 'BINDING_NOT_FOUND' });
    if (entry.lifetime === 'instance') return entry.value;
    if (entry.lifetime === 'singleton' && entry.resolved) return entry.value;
    const value = entry.factory(this);
    if (entry.lifetime === 'singleton') {
      entry.value = value;
      entry.resolved = true;
    }
    return value;
  }

  tryResolve(key, fallback = null) {
    try { return this.resolve(key); } catch { return fallback; }
  }

  tag(key, ...tags) {
    for (const tag of tags.flat()) {
      if (!this._tags.has(tag)) this._tags.set(tag, new Set());
      this._tags.get(tag).add(key);
    }
    return this;
  }

  tagged(tag) {
    return Array.from(this._tags.get(tag) || [], (key) => this.resolve(key));
  }

  _canonical(key) {
    const seen = new Set();
    let current = key;
    while (this._aliases.has(current)) {
      if (seen.has(current)) throw new Error(`Alias cycle: ${key}`);
      seen.add(current);
      current = this._aliases.get(current);
    }
    return current;
  }
}

export class ReadinessRegistry {
  constructor() { this.checks = new Map(); }
  register(name, check, options = {}) { this.checks.set(name, { check, options }); }
  unregister(name) { this.checks.delete(name); }
}
