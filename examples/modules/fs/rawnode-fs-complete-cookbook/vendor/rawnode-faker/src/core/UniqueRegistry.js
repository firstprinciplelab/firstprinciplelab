'use strict';

import { FakerUniqueError } from './errors.js';
import { clampInt, stableStringify } from './utils.js';

function serialize(value) {
  if (typeof value === 'string') return `s:${value}`;
  if (typeof value === 'number') return `n:${value}`;
  if (typeof value === 'bigint') return `b:${value}`;
  if (typeof value === 'boolean') return `z:${value}`;
  if (value === null) return 'null';
  return `j:${stableStringify(value)}`;
}

export class UniqueRegistry {
  constructor(options = {}) {
    this.maxRetries = clampInt(options.maxRetries, 100, 1, 1_000_000);
    this.maxItemsPerScope = clampInt(options.maxItemsPerScope, 1_000_000, 1, 100_000_000);
    this.adapter = options.adapter || null;
    this._scopes = new Map();
    this._stats = { generated: 0, collisions: 0, exhausted: 0, resets: 0 };
  }

  scope(name = 'default') {
    const key = String(name || 'default');
    let set = this._scopes.get(key);
    if (!set) {
      set = new Set();
      this._scopes.set(key, set);
    }
    return set;
  }

  has(value, scope = 'default') {
    const key = serialize(value);
    return this.scope(scope).has(key);
  }

  add(value, scope = 'default') {
    const set = this.scope(scope);
    if (set.size >= this.maxItemsPerScope) {
      throw new FakerUniqueError(`Unique scope "${scope}" reached its ${this.maxItemsPerScope} item limit.`, { scope });
    }
    set.add(serialize(value));
    return value;
  }

  generate(generator, options = {}) {
    const scope = options.scope || 'default';
    const retries = clampInt(options.maxRetries, this.maxRetries, 1, 1_000_000);
    const selector = typeof options.selector === 'function' ? options.selector : (value) => value;

    for (let attempt = 1; attempt <= retries; attempt++) {
      const value = generator(attempt);
      const selected = selector(value);
      if (!this.has(selected, scope)) {
        this.add(selected, scope);
        this._stats.generated++;
        return value;
      }
      this._stats.collisions++;
      options.onCollision?.({ value, selected, scope, attempt });
    }

    this._stats.exhausted++;
    throw new FakerUniqueError(`Unable to generate a unique value in scope "${scope}" after ${retries} attempts.`, {
      scope,
      attempts: retries,
    });
  }

  async generateAsync(generator, options = {}) {
    const scope = options.scope || 'default';
    const retries = clampInt(options.maxRetries, this.maxRetries, 1, 1_000_000);
    const selector = typeof options.selector === 'function' ? options.selector : (value) => value;

    for (let attempt = 1; attempt <= retries; attempt++) {
      const value = await generator(attempt);
      const selected = selector(value);
      const key = serialize(selected);
      const local = this.scope(scope);
      let reserved = !local.has(key);
      if (reserved && this.adapter?.reserve) reserved = await this.adapter.reserve(scope, key);
      else if (reserved && this.adapter?.has) reserved = !(await this.adapter.has(scope, key));

      if (reserved) {
        if (local.size >= this.maxItemsPerScope) {
          throw new FakerUniqueError(`Unique scope "${scope}" reached its item limit.`, { scope });
        }
        local.add(key);
        if (!this.adapter?.reserve && this.adapter?.add) await this.adapter.add(scope, key);
        this._stats.generated++;
        return value;
      }
      this._stats.collisions++;
      await options.onCollision?.({ value, selected, scope, attempt });
    }

    this._stats.exhausted++;
    throw new FakerUniqueError(`Unable to generate a unique value in scope "${scope}" after ${retries} attempts.`, {
      scope,
      attempts: retries,
    });
  }

  reset(scope = undefined) {
    if (scope === undefined) this._scopes.clear();
    else this._scopes.delete(String(scope));
    this._stats.resets++;
    return this;
  }

  stats() {
    return {
      ...this._stats,
      scopes: Object.fromEntries(Array.from(this._scopes, ([name, set]) => [name, set.size])),
    };
  }
}

export default UniqueRegistry;
