'use strict';

import { FakerConfigurationError, FakerSafetyError } from './errors.js';
import { normalizeMethodPath } from './utils.js';

export class CustomGeneratorRegistry {
  constructor(faker) {
    this.faker = faker;
    this._entries = new Map();
  }

  register(name, generator, options = {}) {
    const key = normalizeMethodPath(name);
    if (!key) throw new FakerConfigurationError('Custom generator name cannot be empty.');
    if (typeof generator !== 'function') throw new TypeError('Custom generator must be a function.');
    if (this._entries.has(key) && options.override !== true) {
      throw new FakerConfigurationError(`Custom generator "${key}" is already registered.`);
    }
    this._entries.set(key, {
      name: key,
      generator,
      description: options.description || '',
      sensitive: options.sensitive === true,
      tags: Array.isArray(options.tags) ? options.tags.slice() : [],
      registeredAt: Date.now(),
    });
    this.faker?.events?.dispatch?.('faker:generator:registered', { name: key });
    return this;
  }

  unregister(name) {
    const key = normalizeMethodPath(name);
    const removed = this._entries.delete(key);
    if (removed) this.faker?.events?.dispatch?.('faker:generator:unregistered', { name: key });
    return removed;
  }

  has(name) { return this._entries.has(normalizeMethodPath(name)); }

  get(name) { return this._entries.get(normalizeMethodPath(name)) || null; }

  generate(name, ...args) {
    const entry = this.get(name);
    if (!entry) throw new FakerConfigurationError(`No custom generator is registered as "${name}".`);
    if (entry.sensitive && !this.faker.options.safety.allowSensitive) {
      throw new FakerSafetyError(`Generator "${entry.name}" is marked sensitive and requires safety.allowSensitive=true.`);
    }
    return entry.generator(this._context(entry.name), ...args);
  }

  async generateAsync(name, ...args) {
    return await this.generate(name, ...args);
  }

  list() {
    return Array.from(this._entries.values())
      .map(({ generator: _generator, ...entry }) => ({ ...entry }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  clear() { this._entries.clear(); }

  _context(name) {
    return Object.freeze({
      name,
      faker: this.faker,
      random: this.faker.randomEngine,
      locale: this.faker.locale,
      tenant: this.faker.tenant,
      dataset: (path, options = {}) => this.faker.dataset(path, options),
      unique: (fn, options = {}) => this.faker.unique(fn, options),
    });
  }
}

export default CustomGeneratorRegistry;
