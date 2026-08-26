'use strict';

import { FakerFactory } from './Factory.js';
import { FakerFactoryError } from '../core/errors.js';

export class FactoryRegistry {
  constructor(faker) {
    this.faker = faker;
    this._factories = new Map();
    this._metadata = new Map();
  }

  define(name, definition, options = {}) {
    const key = String(name);
    const { builtin = false, override = false, ...factoryOptions } = options || {};
    if (this._factories.has(key) && override !== true) {
      throw new FakerFactoryError(`Factory "${key}" is already defined.`);
    }
    const factory = new FakerFactory(this.faker, key, definition, factoryOptions);
    this._factories.set(key, factory);
    this._metadata.set(key, { builtin: builtin === true, registeredAt: Date.now() });
    this.faker.events.dispatch('faker:factory:defined', { factory: key, builtin: builtin === true });
    return factory;
  }

  register(name, factory, options = {}) {
    const key = String(name);
    const { builtin = false, override = false } = options || {};
    if (!(factory instanceof FakerFactory)) throw new FakerFactoryError('register() expects a FakerFactory.');
    if (this._factories.has(key) && override !== true) throw new FakerFactoryError(`Factory "${key}" already exists.`);
    this._factories.set(key, factory);
    this._metadata.set(key, { builtin: builtin === true, registeredAt: Date.now() });
    return factory;
  }

  get(name) {
    const factory = this._factories.get(String(name));
    if (!factory) throw new FakerFactoryError(`Factory "${name}" is not registered.`);
    return factory;
  }

  metadata(name) {
    return { ...(this._metadata.get(String(name)) || { builtin: false }) };
  }

  entries(options = {}) {
    const includeBuiltin = options.includeBuiltin !== false;
    return Array.from(this._factories.entries())
      .filter(([name]) => includeBuiltin || this._metadata.get(name)?.builtin !== true)
      .map(([name, factory]) => ({ name, factory, ...this.metadata(name) }));
  }

  has(name) { return this._factories.has(String(name)); }

  remove(name) {
    const key = String(name);
    this._metadata.delete(key);
    return this._factories.delete(key);
  }

  list() { return Array.from(this._factories.keys()).sort(); }

  clear() {
    this._factories.clear();
    this._metadata.clear();
  }
}

export default FactoryRegistry;
