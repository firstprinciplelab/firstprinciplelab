'use strict';

export class CacheDefinitionOperations {
  constructor(options = {}) {
    this.manager = options.manager || null;
    this.app = options.app || this.manager?.app || null;
    this.registry = options.registry || this.manager?.registry || null;
    this.guard = options.guard || this.manager?.guard || null;
  }

  async record(id) {
    if (this.manager?.record) return await this.manager.record(id, 'cache');
    return this.registry.require(id, 'cache');
  }

  async inspect(id) {
    const record = await this.record(id);
    return Object.freeze({
      ok: true,
      definition: record.definition,
      source: record.source,
      fingerprint: record.fingerprint,
    });
  }

  async get(id, variables = {}, options = {}) {
    const record = await this.record(id);
    const compiled = record.target.compileVariables(variables);
    const repository = record.target.repository(this.app, compiled, options);
    const key = record.target.key(compiled);
    const meta = typeof repository.getWithMeta === 'function'
      ? await repository.getWithMeta(key, { quiet: true })
      : { value: await repository.get(key), hit: await repository.has(key) };
    return Object.freeze({
      ok: true,
      value: meta.value,
      hit: meta.hit === true,
      stale: meta.stale === true,
      source: meta.source || null,
      definition: id,
    });
  }

  async remember(id, variables = {}, options = {}) {
    const record = await this.record(id);
    return Object.freeze({
      ok: true,
      definition: id,
      value: await record.target.remember(this.app, variables, options),
    });
  }

  async forget(id, variables = {}, options = {}) {
    const record = await this.record(id);
    return Object.freeze({
      ok: true,
      definition: id,
      forgotten: await record.target.forget(this.app, variables, options),
    });
  }

  async flush(id, variables = {}, options = {}) {
    const record = await this.record(id);
    return Object.freeze({
      ok: true,
      definition: id,
      result: await record.target.flush(this.app, variables, options),
    });
  }

  async invalidate(id, variables = {}, options = {}) {
    this.guard?.assert?.('definition:invalidate', options);
    const result = await this.flush(id, variables, options);
    return Object.freeze({
      ...result,
      reason: options.reason || null,
    });
  }
}

export default CacheDefinitionOperations;
