'use strict';
export class FakeApp {
  constructor(initial = {}) { this.services = new Map(Object.entries(initial)); this.aliases = new Map(); this.container = this; this.basePath = process.cwd(); }
  singleton(key, factory) { if (!this.services.has(key)) this.services.set(key, { factory, singleton: true, created: false, value: null }); return this; }
  bind(key, factory) { this.services.set(key, { factory, singleton: false }); return this; }
  instance(key, value) { this.services.set(key, value); return this; }
  alias(alias, target) { this.aliases.set(alias, target); return this; }
  has(key) { return this.services.has(key) || this.aliases.has(key); }
  bound(key) { return this.has(key); }
  resolve(key) {
    const target = this.aliases.get(key) || key;
    if (!this.services.has(target)) return null;
    const value = this.services.get(target);
    if (!value || typeof value !== 'object' || !('factory' in value)) return value;
    if (!value.singleton) return value.factory(this);
    if (!value.created) { value.value = value.factory(this); value.created = true; }
    return value.value;
  }
  make(key) { return this.resolve(key); }
}
export function createView(templates = {}) {
  return { async render(name, data = {}) { const template = templates[name]; if (typeof template !== 'function') throw new Error(`Unknown test view: ${name}`); return await template(data); } };
}
export default FakeApp;
