'use strict';

const CAPABILITIES = new Set(['loader', 'renderer', 'middleware', 'completion', 'input', 'diagnostic', 'generator']);

export class ConsoleExtensionRegistry {
  constructor(options = {}) {
    this.duplicatePolicy = options.duplicatePolicy || 'error';
    this.extensions = new Map();
    this.frozen = false;
  }

  register(name, extension, options = {}) {
    if (this.frozen) throw new Error('Console extension registry is frozen.');
    const key = String(name || extension?.name || '').trim().toLowerCase();
    if (!key || !extension) throw new TypeError('Console extension requires a name and implementation.');
    const capabilities = [...new Set(options.capabilities || extension.capabilities || [])].map(String);
    for (const capability of capabilities) if (!CAPABILITIES.has(capability)) throw new TypeError(`Unsupported console extension capability [${capability}].`);
    const record = Object.freeze({
      name: key,
      implementation: extension,
      capabilities: Object.freeze(capabilities),
      priority: Number(options.priority ?? extension.priority ?? 0) || 0,
      owner: options.owner || extension.owner || 'application',
      registeredAt: new Date().toISOString(),
    });
    const existing = this.extensions.get(key);
    if (existing) {
      const policy = options.duplicatePolicy || this.duplicatePolicy;
      if (policy === 'ignore') return existing;
      if (policy === 'priority' && existing.priority > record.priority) return existing;
      if (policy !== 'replace' && policy !== 'priority') throw new Error(`Console extension [${key}] is already registered.`);
    }
    this.extensions.set(key, record);
    return record;
  }

  remove(name) { if (this.frozen) throw new Error('Console extension registry is frozen.'); return this.extensions.delete(String(name).toLowerCase()); }
  get(name) { return this.extensions.get(String(name || '').toLowerCase()) || null; }
  forCapability(capability) { return [...this.extensions.values()].filter((entry) => entry.capabilities.includes(capability)).sort((a, b) => b.priority - a.priority); }
  list() { return [...this.extensions.values()].map((entry) => ({ name: entry.name, capabilities: [...entry.capabilities], priority: entry.priority, owner: entry.owner, registeredAt: entry.registeredAt })); }
  freeze() { this.frozen = true; return this; }
}

export default ConsoleExtensionRegistry;
