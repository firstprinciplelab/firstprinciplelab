
'use strict';

// src/rawmongo/orm/factory.js

export class ModelFactory {
  constructor(modelClass, definition = () => ({}), options = {}) {
    this.modelClass = modelClass;
    this.definition = definition;
    this.options = options;
    this._count = 1;
    this._states = [];
    this._afterMaking = [];
    this._afterCreating = [];
  }

  count(n) { this._count = Math.max(1, Number(n) | 0); return this; }
  state(value) { this._states.push(value); return this; }
  afterMaking(fn) { if (typeof fn === 'function') this._afterMaking.push(fn); return this; }
  afterCreating(fn) { if (typeof fn === 'function') this._afterCreating.push(fn); return this; }

  async makeOne(index = 0, overrides = {}) {
    const base = await this.definition({ index, model: this.modelClass, options: this.options });
    let data = { ...(base || {}) };
    for (const state of this._states) {
      const extra = typeof state === 'function' ? await state(data, index) : state;
      data = { ...data, ...(extra || {}) };
    }
    data = { ...data, ...(overrides || {}) };
    let model = new this.modelClass(data);
    for (const hook of this._afterMaking) {
      const next = await hook(model, index);
      if (next) model = next;
    }
    return model;
  }

  async make(overrides = {}) {
    if (this._count === 1) return this.makeOne(0, overrides);
    const out = [];
    for (let i = 0; i < this._count; i++) out.push(await this.makeOne(i, overrides));
    return out;
  }

  async create(overrides = {}, options = {}) {
    const made = await this.make(overrides);
    const list = Array.isArray(made) ? made : [made];
    for (let i = 0; i < list.length; i++) {
      await list[i].save(options);
      for (const hook of this._afterCreating) await hook(list[i], i);
    }
    return Array.isArray(made) ? list : list[0];
  }

  async createChunked({ count = this._count, chunkSize = 1000, overrides = {}, options = {}, onProgress = null } = {}) {
    const records = [];
    let created = 0;
    const total = Math.max(0, Number(count) | 0);
    const size = Math.max(1, Number(chunkSize) | 0);
    for (let offset = 0; offset < total; offset += size) {
      const batch = [];
      const end = Math.min(total, offset + size);
      for (let i = offset; i < end; i++) batch.push((await this.makeOne(i, overrides))._doc);
      const result = await this.modelClass.native().insertMany(batch, options);
      created += batch.length;
      records.push(...batch);
      if (typeof onProgress === 'function') await onProgress({ created, total, result });
      await new Promise((resolve) => setImmediate(resolve));
    }
    return { ok: true, count: created, records };
  }
}

export class FactoryRegistry {
  constructor() { this.definitions = new Map(); }
  define(modelClass, definition, options = {}) {
    this.definitions.set(modelClass, { definition, options });
    return this.factory(modelClass);
  }
  factory(modelClass) {
    const def = this.definitions.get(modelClass) || { definition: () => ({}), options: {} };
    return new ModelFactory(modelClass, def.definition, def.options);
  }
}

export const Factory = new FactoryRegistry();
