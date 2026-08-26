'use strict';

import { deepFreeze } from '../support/index.js';
import { CacheVariableContract } from './CacheVariableContract.js';

export class CacheWarmerDefinition {
  static id = null;
  static version = '1.0.0';
  static cache = null;
  static definition = null;
  static variables = Object.freeze({});
  static concurrency = 4;
  static batchSize = 100;
  static maxItems = 100_000;
  static timeout = '30s';
  static timeoutMs = null;
  static production = false;

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) throw new TypeError('CacheWarmerDefinition requires an id.');
    const cache = this.cache || this.definition || null;
    return deepFreeze({
      kind: 'warmer',
      id,
      version: String(this.version || '1.0.0'),
      cache: cache == null ? null : String(cache),
      definition: cache == null ? null : String(cache),
      variables: new CacheVariableContract(
        this.variables || {},
        { unknown: 'error' },
      ),
      concurrency: Math.max(1, Number(this.concurrency) || 4),
      batchSize: Math.max(1, Number(this.batchSize) || 100),
      maxItems: Math.max(1, Number(this.maxItems) || 100_000),
      timeout: this.timeoutMs ?? this.timeout ?? '30s',
      timeoutMs: Number.isFinite(Number(this.timeoutMs))
        ? Math.max(1, Number(this.timeoutMs))
        : null,
      production: this.production === true,
    });
  }

  static variableContract() {
    return new CacheVariableContract(
      this.variables || {},
      { unknown: 'error' },
    );
  }

  static async entries() {
    return [];
  }

  static async warm({ app, signal, inputs = null } = {}) {
    const values = inputs || await this.entries({ app, signal });
    const list = Array.isArray(values) ? values : [];
    const Definition = this.definition || this.cache;
    if (!Definition?.remember) {
      throw new Error(
        `${this.name} requires an executable cache definition class.`,
      );
    }
    const contract = this.describe();
    const results = [];
    for (
      let offset = 0;
      offset < Math.min(list.length, contract.maxItems);
      offset += contract.batchSize
    ) {
      signal?.throwIfAborted?.();
      const batch = list.slice(offset, offset + contract.batchSize);
      for (
        let cursor = 0;
        cursor < batch.length;
        cursor += contract.concurrency
      ) {
        const slice = batch.slice(cursor, cursor + contract.concurrency);
        results.push(...await Promise.allSettled(
          slice.map((input) => Definition.remember(app, input, { signal })),
        ));
      }
      await new Promise((resolve) => setImmediate(resolve));
    }
    return Object.freeze({
      ok: results.every((entry) => entry.status === 'fulfilled'),
      warmed: results.filter((entry) => entry.status === 'fulfilled').length,
      failed: results.filter((entry) => entry.status === 'rejected').length,
      results: Object.freeze(results),
    });
  }
}

export default CacheWarmerDefinition;
