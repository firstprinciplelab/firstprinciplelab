'use strict';

export class OutboxSourceRegistry {
  constructor() { this.sources = new Map(); }
  register(source) {
    if (!source?.id || typeof source.claim !== 'function') throw new TypeError('Outbox source requires id and claim().');
    if (this.sources.has(source.id)) throw new Error(`Outbox source '${source.id}' is already registered.`);
    this.sources.set(source.id, source);
    return source;
  }
  get(id) { return this.sources.get(String(id)) || null; }
  all() { return [...this.sources.values()]; }
  snapshot() { return Object.freeze({ sources: [...this.sources.keys()] }); }
}

export default OutboxSourceRegistry;
