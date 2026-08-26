'use strict';

export class CapabilityRegistry {
  constructor(initial = []) { this._caps = new Map(); for (const item of initial) this.register(item); }
  register(capability, value = true) {
    if (capability && typeof capability === 'object') {
      const name = capability.name || capability.id;
      if (!name) throw new TypeError('Capability requires name');
      this._caps.set(String(name), Object.freeze({ ...capability, name: String(name) }));
    } else {
      const name = String(capability || '');
      if (!name) throw new TypeError('Capability name required');
      this._caps.set(name, value === true ? Object.freeze({ name, enabled: true }) : value);
    }
    return this;
  }
  has(name) { return this._caps.has(String(name)); }
  get(name) { return this._caps.get(String(name)) || null; }
  remove(name) { return this._caps.delete(String(name)); }
  names() { return Array.from(this._caps.keys()); }
  negotiate(peer = []) {
    const names = Array.isArray(peer) ? peer.map((x) => typeof x === 'string' ? x : x?.name).filter(Boolean) : [];
    return names.filter((name) => this.has(name));
  }
  toJSON() { return Array.from(this._caps.values()); }
}
export default CapabilityRegistry;
