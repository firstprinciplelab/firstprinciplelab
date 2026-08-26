'use strict';

export class FakeApplication {
  constructor(services = {}, options = {}) {
    this.rootPath = options.rootPath || process.cwd();
    this.environment = options.environment || 'testing';
    this.services = new Map(Object.entries(services));
    this.aliases = new Map();
    this.tags = new Map();
    this.container = this;
  }
  instance(key, value) { this.services.set(key, value); return this; }
  singleton(key, factory) { if (!this.services.has(key)) this.services.set(key, typeof factory === 'function' ? factory(this) : factory); return this; }
  bind(key, factory) { return this.singleton(key, factory); }
  alias(alias, original) { this.aliases.set(alias, original); return this; }
  resolve(key) { const canonical = this.aliases.get(key) || key; if (!this.services.has(canonical)) throw Object.assign(new Error(`Service '${String(key)}' is not bound.`), { code: 'FAKE_SERVICE_MISSING' }); return this.services.get(canonical); }
  tryResolve(key, fallback = null) { try { return this.resolve(key); } catch { return fallback; } }
  has(key) { return this.services.has(this.aliases.get(key) || key); }
  bound(key) { return this.has(key); }
  tag(key, ...tags) { for (const tag of tags.flat()) { const values = this.tags.get(tag) || new Set(); values.add(key); this.tags.set(tag, values); } return this; }
  tagged(tag) { return [...(this.tags.get(tag) || [])].map((key) => this.resolve(key)); }
  taggedAsync(tag) { return Promise.resolve(this.tagged(tag)); }
  currentScope() { return null; }
}
export default FakeApplication;
