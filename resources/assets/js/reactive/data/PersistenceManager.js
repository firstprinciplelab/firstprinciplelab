
'use strict';

export class MemoryPersistenceDriver { constructor() { this.data = new Map(); } async get(key) { return this.data.get(String(key)); } async set(key, value) { this.data.set(String(key), value); } async delete(key) { return this.data.delete(String(key)); } async clear() { this.data.clear(); } async close() { this.data.clear(); } }
export class LocalStorageDriver { constructor(options = {}) { this.storage = options.storage || globalThis.localStorage; this.prefix = options.prefix || 'rawnode-reactive:'; } async get(key) { const value = this.storage?.getItem?.(this.prefix + key); return value == null ? undefined : JSON.parse(value); } async set(key, value) { this.storage?.setItem?.(this.prefix + key, JSON.stringify(value)); } async delete(key) { this.storage?.removeItem?.(this.prefix + key); } async clear() { if (!this.storage) return; for (let index = this.storage.length - 1; index >= 0; index--) { const key = this.storage.key(index); if (key?.startsWith(this.prefix)) this.storage.removeItem(key); } } async close() {} }
export class PersistenceManager {
  constructor(options = {}) { this.driver = options.driver || (typeof localStorage !== 'undefined' ? new LocalStorageDriver(options) : new MemoryPersistenceDriver()); this.namespace = options.namespace || 'app'; this.version = Number(options.version) || 1; this.migrations = new Map(Object.entries(options.migrations || {}).map(([k, v]) => [Number(k), v])); }
  key(key) { return `${this.namespace}:${key}`; }
  async initialize() { const stored = (await this.driver.get(this.key('__version'))) || 0; for (let version = stored + 1; version <= this.version; version++) await this.migrations.get(version)?.(this); await this.driver.set(this.key('__version'), this.version); return this; }
  get(key) { return this.driver.get(this.key(key)); } set(key, value) { return this.driver.set(this.key(key), value); } delete(key) { return this.driver.delete(this.key(key)); } clear() { return this.driver.clear(); } close() { return this.driver.close?.(); }
}
