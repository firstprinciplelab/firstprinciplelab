'use strict';

import { Sequence } from './Sequence.js';
import { normalizePersistenceAdapter, persistRecords } from './PersistenceAdapter.js';
import { FakerFactoryError } from '../core/errors.js';
import { ensureNotAborted, immediate, isPlainObject, normalizeCount } from '../core/utils.js';

function isPromiseLike(value) {
  return value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function';
}

function mergeRecord(base, overlay, context) {
  if (overlay == null) return base;
  const resolved = typeof overlay === 'function' ? overlay(context) : overlay;
  if (isPromiseLike(resolved)) return resolved.then((value) => mergeRecord(base, value, context));
  if (!isPlainObject(resolved)) throw new FakerFactoryError('Factory definitions and states must resolve to plain objects.');
  return { ...base, ...resolved };
}

function resolveProperties(record, context, asyncMode) {
  const entries = Object.entries(record);
  if (!asyncMode) {
    const out = {};
    for (const [key, value] of entries) {
      const resolved = typeof value === 'function' ? value({ ...context, record: out, key }) : value;
      if (isPromiseLike(resolved)) throw new FakerFactoryError(`Async attribute "${key}" encountered in make(); use makeAsync() or create().`);
      out[key] = resolved;
    }
    return out;
  }

  return (async () => {
    const out = {};
    for (const [key, value] of entries) out[key] = typeof value === 'function' ? await value({ ...context, record: out, key }) : value;
    return out;
  })();
}

function relationName(factoryName) {
  const base = String(factoryName || 'related').replace(/Factory$/i, '');
  return `${base.charAt(0).toLowerCase()}${base.slice(1)}`;
}

export class FakerFactory {
  constructor(faker, name, definition, options = {}, config = {}) {
    if (!faker) throw new FakerFactoryError('Factory requires a faker instance.');
    if (!name) throw new FakerFactoryError('Factory name is required.');
    if (typeof definition !== 'function' && !isPlainObject(definition)) {
      throw new FakerFactoryError('Factory definition must be a function or plain object.');
    }

    this.faker = faker;
    this.name = String(name);
    this.definition = definition;
    this.options = {
      states: new Map(),
      callbacks: { afterMaking: [], afterCreating: [] },
      ...options,
      states: options.states instanceof Map ? options.states : new Map(Object.entries(options.states || {})),
      callbacks: {
        afterMaking: [...(options.callbacks?.afterMaking || [])],
        afterCreating: [...(options.callbacks?.afterCreating || [])],
      },
    };
    this._config = {
      count: null,
      states: [],
      sequence: null,
      parents: [],
      children: [],
      overrides: {},
      transient: {},
      persistence: options.persistence || null,
      tenant: faker.tenant,
      recycled: [],
      ...config,
    };
  }

  _clone(patch = {}) {
    return new FakerFactory(this.faker, this.name, this.definition, this.options, {
      ...this._config,
      states: [...this._config.states],
      parents: [...this._config.parents],
      children: [...this._config.children],
      recycled: [...this._config.recycled],
      overrides: { ...this._config.overrides },
      transient: { ...this._config.transient },
      ...patch,
    });
  }

  count(count) { return this._clone({ count: normalizeCount(count, 1) }); }

  state(nameOrResolver, ...args) {
    let resolver = nameOrResolver;
    if (typeof nameOrResolver === 'string') {
      resolver = this.options.states.get(nameOrResolver);
      if (!resolver) throw new FakerFactoryError(`State "${nameOrResolver}" is not defined on factory "${this.name}".`);
      if (args.length) {
        const original = resolver;
        resolver = (context) => typeof original === 'function' ? original(context, ...args) : original;
      }
    }
    return this._clone({ states: [...this._config.states, resolver] });
  }

  defineState(name, resolver) {
    this.options.states.set(String(name), resolver);
    return this;
  }

  sequence(...states) { return this._clone({ sequence: new Sequence(...states) }); }

  for(parent, relationship = undefined, options = {}) {
    return this._clone({
      parents: [...this._config.parents, {
        source: parent,
        relationship: relationship || relationName(parent?.name || 'parent'),
        ...options,
      }],
    });
  }

  has(child, relationship = undefined, options = {}) {
    if (!(child instanceof FakerFactory)) throw new FakerFactoryError('has() expects another FakerFactory.');
    return this._clone({
      children: [...this._config.children, {
        factory: child,
        relationship: relationship || `${relationName(child.name)}s`,
        foreignKey: options.foreignKey || `${relationName(this.name)}Id`,
        ...options,
      }],
    });
  }

  afterMaking(callback) {
    if (typeof callback !== 'function') throw new TypeError('afterMaking callback must be a function.');
    return this._clone({ localAfterMaking: [...(this._config.localAfterMaking || []), callback] });
  }

  afterCreating(callback) {
    if (typeof callback !== 'function') throw new TypeError('afterCreating callback must be a function.');
    return this._clone({ localAfterCreating: [...(this._config.localAfterCreating || []), callback] });
  }

  transient(values = {}) { return this._clone({ transient: { ...this._config.transient, ...values } }); }
  with(overrides = {}) { return this._clone({ overrides: { ...this._config.overrides, ...overrides } }); }
  tenant(value) { return this._clone({ tenant: value }); }
  persistWith(adapter) { return this._clone({ persistence: adapter }); }
  recycle(...records) { return this._clone({ recycled: [...this._config.recycled, ...records.flat()] }); }

  make(overrides = {}) {
    const count = this._config.count;
    if (count === null) return this._makeOneSync(0, overrides);
    return Array.from({ length: count }, (_, index) => this._makeOneSync(index, overrides));
  }

  async makeAsync(overrides = {}) {
    const count = this._config.count;
    if (count === null) return await this._makeOneAsync(0, overrides);
    const out = [];
    const budgetMs = Number(this.options.budgetMs ?? 4);
    const maxPerSlice = Number(this.options.maxPerSlice ?? 1_000);
    let sliceStarted = performance.now();
    let sliceCount = 0;
    for (let index = 0; index < count; index++) {
      out.push(await this._makeOneAsync(index, overrides));
      sliceCount++;
      if (sliceCount >= maxPerSlice || performance.now() - sliceStarted >= budgetMs) {
        await immediate();
        sliceStarted = performance.now();
        sliceCount = 0;
      }
    }
    return out;
  }

  async create(overrides = {}) {
    const records = [];
    const count = this._config.count === null ? 1 : this._config.count;
    const budgetMs = Number(this.options.budgetMs ?? 4);
    const maxPerSlice = Number(this.options.maxPerSlice ?? 1_000);
    let sliceStarted = performance.now();
    let sliceCount = 0;
    for (let index = 0; index < count; index++) {
      records.push(await this._makeOneAsync(index, overrides, false));
      sliceCount++;
      if (sliceCount >= maxPerSlice || performance.now() - sliceStarted >= budgetMs) {
        await immediate();
        sliceStarted = performance.now();
        sliceCount = 0;
      }
    }
    const adapter = normalizePersistenceAdapter(this._config.persistence || this.options.persistence || this.faker.persistence);
    const timer = this.faker.metrics.timer('factory_persist', { factory: this.name });

    try {
      const persisted = await persistRecords(adapter, records, {
        faker: this.faker,
        factory: this,
        tenant: this._config.tenant,
        model: this.options.model,
        collection: this.options.collection,
      });

      const result = persisted;
      for (let index = 0; index < result.length; index++) {
        await this._createChildren(result[index], index);
        for (const callback of [...this.options.callbacks.afterCreating, ...(this._config.localAfterCreating || [])]) {
          await callback(result[index], { faker: this.faker, factory: this, index });
        }
      }
      this.faker.metrics.increment('factory_created_total', result.length, { factory: this.name });
      this.faker.events.dispatch('faker:factory:created', { factory: this.name, count: result.length });
      return this._config.count === null ? result[0] : result;
    } finally {
      timer();
    }
  }

  async createMany(count, overrides = {}) { return await this.count(count).create(overrides); }

  /**
   * Lazily generate factory records through the shared backpressure-aware faker stream.
   * This does not persist records; pair it with createChunked() for bounded database writes.
   */
  stream(options = {}) {
    const count = options.count ?? this._config.count ?? 1;
    return this.faker.stream(this, { ...options, count });
  }

  /**
   * Persist a large factory run in bounded chunks without retaining the complete
   * generated graph in memory. Set collect:true when the caller explicitly needs
   * all persisted records returned.
   */
  async createChunked(options = {}) {
    const overrides = options.overrides || {};
    const count = normalizeCount(options.count ?? this._config.count ?? 1, 1, options.maxCount ?? 100_000_000);
    const chunkSize = normalizeCount(options.chunkSize ?? this.options.chunkSize ?? 1_000, 1, 1_000_000) || 1;
    const collect = options.collect === true;
    const adapter = normalizePersistenceAdapter(options.persistence || this._config.persistence || this.options.persistence || this.faker.persistence);
    if (!adapter) throw new FakerFactoryError(`Factory "${this.name}" has no persistence adapter.`);

    const timer = this.faker.metrics.timer('factory_persist_chunked', { factory: this.name });
    const startedAt = Date.now();
    const collected = collect ? [] : null;
    let created = 0;
    let chunks = 0;

    try {
      for (let start = 0; start < count; start += chunkSize) {
        ensureNotAborted(options.signal);
        const end = Math.min(count, start + chunkSize);
        const generated = [];

        for (let index = start; index < end; index++) {
          generated.push(await this._makeOneAsync(index, overrides, false));
        }

        const persisted = await persistRecords(adapter, generated, {
          faker: this.faker,
          factory: this,
          tenant: this._config.tenant,
          model: this.options.model,
          collection: this.options.collection,
          chunkSize,
        });

        for (let offset = 0; offset < persisted.length; offset++) {
          const index = start + offset;
          const record = persisted[offset];
          await this._createChildren(record, index);
          for (const callback of [...this.options.callbacks.afterCreating, ...(this._config.localAfterCreating || [])]) {
            await callback(record, { faker: this.faker, factory: this, index });
          }
          await options.onRecord?.(record, { index, factory: this, faker: this.faker });
          if (collect) collected.push(record);
          created++;
        }

        chunks++;
        this.faker.metrics.increment('factory_chunks_total', 1, { factory: this.name });
        this.faker.events.dispatch('faker:factory:chunk', {
          factory: this.name,
          chunk: chunks,
          count: persisted.length,
          created,
          total: count,
        });
        await options.onProgress?.({ factory: this, chunk: chunks, created, total: count });
        if (end < count) await immediate();
      }

      this.faker.metrics.increment('factory_created_total', created, { factory: this.name });
      this.faker.events.dispatch('faker:factory:created', { factory: this.name, count: created, chunks });
      return { count: created, chunks, elapsedMs: Date.now() - startedAt, records: collected };
    } finally {
      timer();
    }
  }

  _context(index) {
    return {
      faker: this.faker,
      factory: this,
      index,
      sequence: index,
      tenant: this._config.tenant,
      transient: this._config.transient,
      random: this.faker.randomEngine.fork(`factory:${this.name}:${index}`),
    };
  }

  _makeOneSync(index, overrides, includeChildren = true) {
    const context = this._context(index);
    let record = mergeRecord({}, this.definition, context);
    if (isPromiseLike(record)) throw new FakerFactoryError(`Async definition encountered in factory "${this.name}"; use makeAsync().`);
    record = resolveProperties(record, context, false);

    for (const state of this._config.states) {
      const next = mergeRecord(record, state, { ...context, record });
      if (isPromiseLike(next)) throw new FakerFactoryError(`Async state encountered in factory "${this.name}"; use makeAsync().`);
      record = resolveProperties(next, context, false);
    }
    if (this._config.sequence) {
      const next = mergeRecord(record, this._config.sequence.resolve(index, { ...context, record }), context);
      if (isPromiseLike(next)) throw new FakerFactoryError(`Async sequence encountered in factory "${this.name}"; use makeAsync().`);
      record = resolveProperties(next, context, false);
    }

    record = { ...record, ...resolveProperties({ ...this._config.overrides, ...overrides }, { ...context, record }, false) };
    record = this._resolveParentsSync(record, context);
    if (includeChildren) record = this._resolveChildrenSync(record, context);
    for (const callback of [...this.options.callbacks.afterMaking, ...(this._config.localAfterMaking || [])]) {
      const returned = callback(record, context);
      if (isPromiseLike(returned)) throw new FakerFactoryError(`Async afterMaking callback encountered in make(); use makeAsync().`);
      if (returned !== undefined) record = returned;
    }
    this.faker.metrics.increment('factory_made_total', 1, { factory: this.name });
    return record;
  }

  async _makeOneAsync(index, overrides, includeChildren = true) {
    const context = this._context(index);
    let record = await mergeRecord({}, this.definition, context);
    record = await resolveProperties(record, context, true);
    for (const state of this._config.states) record = await resolveProperties(await mergeRecord(record, state, { ...context, record }), context, true);
    if (this._config.sequence) record = await resolveProperties(await mergeRecord(record, this._config.sequence.resolve(index, { ...context, record }), context), context, true);
    record = { ...record, ...await resolveProperties({ ...this._config.overrides, ...overrides }, { ...context, record }, true) };
    record = await this._resolveParentsAsync(record, context);
    if (includeChildren) record = await this._resolveChildrenAsync(record, context);
    for (const callback of [...this.options.callbacks.afterMaking, ...(this._config.localAfterMaking || [])]) {
      const returned = await callback(record, context);
      if (returned !== undefined) record = returned;
    }
    this.faker.metrics.increment('factory_made_total', 1, { factory: this.name });
    return record;
  }

  _resolveParentsSync(record, context) {
    for (const relation of this._config.parents) {
      let parent = relation.source;
      if (parent instanceof FakerFactory) parent = parent.make(relation.overrides || {});
      else if (typeof parent === 'function') parent = parent(context);
      if (isPromiseLike(parent)) throw new FakerFactoryError('Async parent relation encountered in make(); use makeAsync().');
      record[relation.relationship] = parent;
      if (relation.foreignKey && parent) record[relation.foreignKey] = parent[relation.ownerKey || 'id'] ?? parent._id;
    }
    return record;
  }

  async _resolveParentsAsync(record, context) {
    for (const relation of this._config.parents) {
      let parent = relation.source;
      if (parent instanceof FakerFactory) parent = await parent.makeAsync(relation.overrides || {});
      else if (typeof parent === 'function') parent = await parent(context);
      record[relation.relationship] = parent;
      if (relation.foreignKey && parent) record[relation.foreignKey] = parent[relation.ownerKey || 'id'] ?? parent._id;
    }
    return record;
  }

  _resolveChildrenSync(record, context) {
    for (const relation of this._config.children) {
      const ownerId = record[relation.ownerKey || 'id'] ?? record._id ?? null;
      let child = relation.factory.state({ [relation.foreignKey]: ownerId });
      if (relation.count !== undefined) child = child.count(relation.count);
      const value = child.make(relation.overrides || {});
      record[relation.relationship] = value;
    }
    return record;
  }

  async _resolveChildrenAsync(record, context) {
    for (const relation of this._config.children) {
      const ownerId = record[relation.ownerKey || 'id'] ?? record._id ?? null;
      let child = relation.factory.state({ [relation.foreignKey]: ownerId });
      if (relation.count !== undefined) child = child.count(relation.count);
      record[relation.relationship] = await child.makeAsync(relation.overrides || {});
    }
    return record;
  }

  async _createChildren(record, index) {
    for (const relation of this._config.children) {
      const ownerId = record[relation.ownerKey || 'id'] ?? record._id ?? null;
      let child = relation.factory.state({ [relation.foreignKey]: ownerId });
      if (relation.count !== undefined) child = child.count(relation.count);
      if (relation.persist !== false) {
        const created = await child.create(relation.overrides || {});
        if (relation.attach !== false) record[relation.relationship] = created;
      }
    }
  }

  describe() {
    return {
      name: this.name,
      count: this._config.count,
      states: Array.from(this.options.states.keys()),
      appliedStates: this._config.states.length,
      parents: this._config.parents.map((entry) => entry.relationship),
      children: this._config.children.map((entry) => entry.relationship),
      persistent: !!(this._config.persistence || this.options.persistence || this.faker.persistence),
    };
  }
}

export default FakerFactory;
