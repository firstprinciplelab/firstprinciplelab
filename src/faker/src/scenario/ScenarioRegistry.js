'use strict';

import { FakerConfigurationError } from '../core/errors.js';
import { normalizeMethodPath } from '../core/utils.js';

export class ScenarioRegistry {
  constructor(faker) {
    this.faker = faker;
    this._scenarios = new Map();
  }

  register(name, handler, options = {}) {
    const key = normalizeMethodPath(name);
    if (!key) throw new FakerConfigurationError('Scenario name cannot be empty.');
    if (typeof handler !== 'function') throw new TypeError('Scenario handler must be a function.');
    if (this._scenarios.has(key) && options.override !== true) {
      throw new FakerConfigurationError(`Scenario "${key}" is already registered.`);
    }
    this._scenarios.set(key, {
      name: key,
      handler,
      description: options.description || '',
      tags: Array.isArray(options.tags) ? options.tags.slice() : [],
      builtin: options.builtin === true,
      registeredAt: Date.now(),
    });
    return this;
  }

  has(name) { return this._scenarios.has(normalizeMethodPath(name)); }

  get(name) {
    const key = normalizeMethodPath(name);
    return this._scenarios.get(key) || null;
  }

  entries(options = {}) {
    const includeBuiltin = options.includeBuiltin !== false;
    return Array.from(this._scenarios.values())
      .filter((entry) => includeBuiltin || entry.builtin !== true)
      .map((entry) => ({ ...entry, tags: entry.tags.slice() }));
  }

  async run(name, options = {}) {
    const key = normalizeMethodPath(name);
    const entry = this._scenarios.get(key);
    if (!entry) throw new FakerConfigurationError(`Scenario "${key}" is not registered.`);
    const timer = this.faker.metrics.timer('scenario_run', { scenario: key });
    this.faker.events.dispatch('faker:scenario:started', { scenario: key });
    try {
      const result = await entry.handler({
        faker: this.faker,
        options,
        scenario: entry,
        seed: this.faker.randomEngine.snapshot().seed,
        tenant: this.faker.tenant,
      });
      this.faker.metrics.increment('scenario_completed_total', 1, { scenario: key });
      this.faker.events.dispatch('faker:scenario:completed', { scenario: key });
      return result;
    } catch (error) {
      this.faker.metrics.increment('scenario_failed_total', 1, { scenario: key });
      this.faker.events.dispatch('faker:scenario:failed', { scenario: key, message: error.message });
      throw error;
    } finally {
      timer();
    }
  }

  list() {
    return Array.from(this._scenarios.values())
      .map(({ handler: _handler, builtin: _builtin, registeredAt: _registeredAt, ...entry }) => ({ ...entry, tags: entry.tags.slice() }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  remove(name) { return this._scenarios.delete(normalizeMethodPath(name)); }
  clear() { this._scenarios.clear(); }
}

export default ScenarioRegistry;
