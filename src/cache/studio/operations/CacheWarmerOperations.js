'use strict';

export class CacheWarmerOperations {
  constructor(options = {}) {
    this.manager = options.manager || null;
    this.app = options.app || this.manager?.app || null;
    this.registry = options.registry || this.manager?.registry || null;
    this.definitions = options.definitions || this.registry;
    this.maxItems = Math.max(1, Number(options.maxItems) || 100_000);
    this.maxConcurrency = Math.max(1, Number(options.maxConcurrency) || 32);
  }

  async record(id, kind) {
    if (this.manager?.record) return await this.manager.record(id, kind);
    return this.registry.require(id, kind);
  }

  async plan(id, variables = {}) {
    const record = await this.record(id, 'warmer');
    const definition = record.definition;
    const compiled = definition.variables.compile(variables);
    const entries = await record.target.entries({
      app: this.app,
      variables: compiled,
      dryRun: true,
    });
    const list = await materialize(entries, Math.min(definition.maxItems || this.maxItems, this.maxItems));
    return Object.freeze({
      ok: true,
      warmer: id,
      cache: definition.cache,
      entries: list.length,
      sample: Object.freeze(list.slice(0, 10)),
    });
  }

  async run(id, variables = {}, options = {}) {
    const record = await this.record(id, 'warmer');
    const definition = record.definition;
    const compiled = definition.variables.compile(variables);
    const cache = await this.record(definition.cache, 'cache');
    const entries = await materialize(
      await record.target.entries({
        app: this.app,
        variables: compiled,
        signal: options.signal,
      }),
      Math.min(definition.maxItems || this.maxItems, this.maxItems),
    );
    const concurrency = Math.min(
      definition.concurrency || this.maxConcurrency,
      this.maxConcurrency,
      Math.max(1, entries.length),
    );
    let cursor = 0;
    let warmed = 0;
    const failed = [];
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (cursor < entries.length) {
          options.signal?.throwIfAborted?.();
          const index = cursor++;
          const entryVariables = entries[index];
          try {
            await cache.target.remember(this.app, entryVariables, {
              signal: options.signal,
            });
            warmed++;
          } catch (error) {
            failed.push({
              index,
              code: error.code || null,
              message: error.message,
            });
            if (options.failFast) throw error;
          }
          if ((index + 1) % 100 === 0) {
            await new Promise((resolve) => setImmediate(resolve));
          }
        }
      }),
    );
    return Object.freeze({
      ok: failed.length === 0,
      warmer: id,
      cache: definition.cache,
      warmed,
      failed: Object.freeze(failed),
    });
  }
}

async function materialize(value, max) {
  const output = [];
  if (value == null) return output;
  if (typeof value[Symbol.asyncIterator] === 'function') {
    for await (const entry of value) {
      output.push(entry);
      if (output.length >= max) break;
    }
    return output;
  }
  if (typeof value[Symbol.iterator] === 'function') {
    for (const entry of value) {
      output.push(entry);
      if (output.length >= max) break;
    }
    return output;
  }
  return [value];
}

export default CacheWarmerOperations;
