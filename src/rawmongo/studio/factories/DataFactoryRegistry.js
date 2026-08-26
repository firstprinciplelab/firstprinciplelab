'use strict';
export class DataFactoryRegistry { constructor(options = {}) { this.limit = options.limit || 4096; this.factories = new Map(); }
  register(name, factory, options = {}) { const key = String(name || factory?.name || '').trim(); if (!key) throw new TypeError('Factory name required.'); if (this.factories.size >= this.limit && !this.factories.has(key)) throw new Error('Factory registry limit exceeded.'); if (this.factories.has(key) && options.replace !== true) throw new Error(`Factory already registered: ${key}`); this.factories.set(key, factory); return factory; }
  get(name) { return this.factories.get(String(name)) || null; } require(name) { const value = this.get(name); if (!value) throw new Error(`Factory not found: ${name}`); return value; } list() { return Object.freeze([...this.factories.entries()].map(([name, factory]) => Object.freeze({ name, className: factory?.name || null })).sort((a,b) => a.name.localeCompare(b.name))); } }
export default DataFactoryRegistry;
