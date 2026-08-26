'use strict';

import { randomUUID } from 'node:crypto';

function clone(value) {
  try { return structuredClone(value); }
  catch { return JSON.parse(JSON.stringify(value)); }
}

export class ReconciliationRegistry {
  constructor(options = {}) {
    this.repository = options.repository || null;
    this.maxItems = Math.max(1, Number(options.maxItems || 10_000));
    this.items = new Map();
    this.order = [];
  }

  async record(input = {}) {
    const entry = Object.freeze({
      schemaVersion: 1,
      id: String(input.id || randomUUID()),
      operationId: input.operationId || null,
      correlationId: input.correlationId || null,
      operation: input.operation || 'unknown',
      state: input.state || 'pending',
      uri: input.uri || null,
      source: input.source || null,
      destination: input.destination || null,
      mount: input.mount || null,
      reason: input.reason || 'cross-resource-commit-failed',
      objectCommitted: input.objectCommitted === true,
      metadataCommitted: input.metadataCommitted === true,
      sourceDeleted: input.sourceDeleted == null ? null : input.sourceDeleted === true,
      details: clone(input.details || {}),
      createdAt: input.createdAt || new Date().toISOString(),
      updatedAt: input.updatedAt || new Date().toISOString(),
    });
    if (this.repository?.record) return await this.repository.record(entry);
    this.items.set(entry.id, entry);
    this.order.push(entry.id);
    while (this.order.length > this.maxItems) {
      const id = this.order.shift();
      this.items.delete(id);
    }
    return clone(entry);
  }

  async list(options = {}) {
    if (this.repository?.list) return await this.repository.list(options);
    const limit = Math.max(1, Math.min(1000, Number(options.limit || 100)));
    const state = options.state || null;
    const output = [];
    for (let index = this.order.length - 1; index >= 0 && output.length < limit; index--) {
      const entry = this.items.get(this.order[index]);
      if (!entry || (state && entry.state !== state)) continue;
      output.push(clone(entry));
    }
    return output;
  }

  async resolve(id, details = {}) {
    if (this.repository?.resolve) return await this.repository.resolve(id, details);
    const current = this.items.get(String(id));
    if (!current) return null;
    const next = Object.freeze({
      ...current,
      state: 'resolved',
      resolution: clone(details),
      updatedAt: new Date().toISOString(),
    });
    this.items.set(next.id, next);
    return clone(next);
  }

  async count(options = {}) {
    if (this.repository?.count) return await this.repository.count(options);
    if (!options.state) return this.items.size;
    let count = 0;
    for (const entry of this.items.values()) if (entry.state === options.state) count++;
    return count;
  }

  async health() {
    if (this.repository?.health) return await this.repository.health();
    return { ok: true, state: 'ready', pending: await this.count({ state: 'pending' }), durable: false };
  }

  async close() { await this.repository?.close?.(); }
}

export default ReconciliationRegistry;
