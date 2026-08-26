'use strict';

import { FakerSchema } from './Schema.js';
import { FakerSchemaError } from '../core/errors.js';

export class SchemaRegistry {
  constructor(faker) {
    this.faker = faker;
    this._schemas = new Map();
    this._metadata = new Map();
  }

  define(name, fields, options = {}) {
    const key = String(name);
    const { builtin = false, override = false, ...schemaOptions } = options || {};
    const schema = fields instanceof FakerSchema ? fields : new FakerSchema(key, fields, schemaOptions);
    if (this._schemas.has(key) && override !== true) throw new FakerSchemaError(`Schema "${key}" is already registered.`);
    this._schemas.set(key, schema);
    this._metadata.set(key, { builtin: builtin === true, registeredAt: Date.now() });
    this.faker.events.dispatch('faker:schema:registered', { schema: key, builtin: builtin === true });
    return schema;
  }

  register(name, schema, options = {}) {
    const key = String(name);
    const { builtin = false, override = false } = options || {};
    if (!(schema instanceof FakerSchema)) throw new FakerSchemaError('SchemaRegistry.register expects a FakerSchema.');
    if (this._schemas.has(key) && override !== true) throw new FakerSchemaError(`Schema "${key}" is already registered.`);
    this._schemas.set(key, schema);
    this._metadata.set(key, { builtin: builtin === true, registeredAt: Date.now() });
    return schema;
  }

  get(name) {
    const schema = this._schemas.get(String(name));
    if (!schema) throw new FakerSchemaError(`Schema "${name}" is not registered.`);
    return schema;
  }

  metadata(name) {
    return { ...(this._metadata.get(String(name)) || { builtin: false }) };
  }

  entries(options = {}) {
    const includeBuiltin = options.includeBuiltin !== false;
    return Array.from(this._schemas.entries())
      .filter(([name]) => includeBuiltin || this._metadata.get(name)?.builtin !== true)
      .map(([name, schema]) => ({ name, schema, ...this.metadata(name) }));
  }

  has(name) { return this._schemas.has(String(name)); }

  remove(name) {
    const key = String(name);
    this._metadata.delete(key);
    return this._schemas.delete(key);
  }

  list() { return Array.from(this._schemas.keys()).sort(); }
  generate(name, context = {}) { return this.get(name).generate(this.faker, context); }
  generateAsync(name, context = {}) { return this.get(name).generateAsync(this.faker, context); }

  clear() {
    this._schemas.clear();
    this._metadata.clear();
  }
}

export default SchemaRegistry;
