'use strict';
export class HttpScenarioRegistry {
  constructor(values = []) { this.values = new Map(); for (const value of values) this.register(value); }
  register(value, options = {}) { const id = String(value?.id || value?.describe?.()?.id || '').trim(); if (!id) throw new TypeError('HTTP scenario id is required.'); if (this.values.has(id) && options.replace !== true) throw new Error(`HTTP scenario [${id}] is already registered.`); const normalized = Object.freeze(typeof value?.describe === 'function' ? value.describe() : { ...value, id }); this.values.set(id, normalized); return normalized; }
  get(id) { return this.values.get(String(id)) || null; }
  require(id) { const value = this.get(id); if (!value) throw new Error(`HTTP scenario [${id}] was not found.`); return value; }
  all() { return Object.freeze([...this.values.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)))); }
}
export default HttpScenarioRegistry;
