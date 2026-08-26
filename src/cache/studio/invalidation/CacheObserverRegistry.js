'use strict';

export class CacheObserverRegistry {
  constructor() {
    this.records = new Map();
  }

  register(definition, options = {}) {
    const value = definition?.definition
      || (typeof definition?.describe === 'function'
        ? definition.describe()
        : definition);
    const id = String(value?.id || definition?.name || '').trim();
    if (!id) throw new TypeError('Cache observer id is required.');
    if (this.records.has(id) && !options.replace) {
      throw new Error(`Duplicate cache observer: ${id}`);
    }
    this.records.set(id, definition);
    return definition;
  }

  get(id) { return this.records.get(String(id)) || null; }
  list() {
    return Object.freeze(
      [...this.records.entries()]
        .map(([id, value]) => Object.freeze({ id, value }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  }
}

export default CacheObserverRegistry;
