'use strict';
export class UdpPresetRegistry {
  constructor(presets = []) { this.presets = new Map(); for (const preset of presets) this.register(preset); }
  register(preset, options = {}) { const id = String(preset?.id || '').trim(); if (!id) throw new TypeError('UDP preset id is required.'); if (this.presets.has(id) && options.replace !== true) throw new Error(`UDP preset [${id}] is already registered.`); const value = Object.freeze({ ...preset, id }); this.presets.set(id, value); return value; }
  get(id) { return this.presets.get(String(id)) || null; }
  require(id) { const value = this.get(id); if (!value) throw new Error(`UDP preset [${id}] was not found.`); return value; }
  all() { return Object.freeze([...this.presets.values()].sort((a, b) => a.id.localeCompare(b.id))); }
}
export default UdpPresetRegistry;
