'use strict';
export class DataPresetRegistry {
  constructor(options = {}) { this.presets = new Map(); for (const [name, value] of Object.entries(options.presets || builtins())) this.register(name, value); }
  register(name, value, options = {}) { const key = String(name).trim(); if (!key) throw new TypeError('Preset name required.'); if (this.presets.has(key) && options.replace !== true) throw new Error(`Data preset already registered: ${key}`); this.presets.set(key, Object.freeze({ name: key, ...(value || {}) })); return this; }
  get(name = 'default') { return this.presets.get(String(name)) || null; } require(name = 'default') { const preset = this.get(name); if (!preset) throw new Error(`Data preset not found: ${name}`); return preset; } list() { return Object.freeze([...this.presets.values()].sort((a,b)=>a.name.localeCompare(b.name))); }
}
function builtins() { return {
  default: { tenant: false, cache: false, events: true, softDeletes: false, timestamps: true },
  tenant: { tenant: true, cache: true, events: true, softDeletes: true, timestamps: true },
  ecommerce: { tenant: true, cache: true, events: true, softDeletes: true, timestamps: true, factory: true, seeder: true },
  reference: { tenant: false, cache: true, events: false, softDeletes: false, timestamps: true, productionSeed: true },
  ledger: { tenant: true, cache: false, events: true, softDeletes: false, timestamps: true, immutable: true },
  projection: { tenant: true, cache: true, events: true, softDeletes: false, timestamps: true, projection: true },
}; }
export default DataPresetRegistry;
