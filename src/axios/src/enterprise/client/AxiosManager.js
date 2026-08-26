'use strict';

import { AxiosConfiguration } from '../foundation/AxiosConfiguration.js';
import { HttpClient } from './HttpClient.js';
import { HttpConfigurationError } from '../errors/index.js';
import { deepMerge } from '../support/object.js';

export class AxiosManager {
  constructor(options = {}) {
    this.configuration = options.configuration instanceof AxiosConfiguration ? options.configuration : new AxiosConfiguration(options.config || options);
    this.defaultName = options.default || this.configuration.value.default || 'default';
    this.definitions = new Map(Object.entries(this.configuration.value.clients || {}));
    this.clients = new Map();
    this.factories = new Map();
    this.shared = { events: options.events || null, logger: options.logger || null, cache: options.cache || null };
    this.closed = false;
  }

  define(name, options = {}, settings = {}) {
    if (this.closed) throw new HttpConfigurationError('Axios manager is closed.', { code: 'AXIOS_MANAGER_CLOSED' });
    const key = String(name);
    if (this.definitions.has(key) && settings.replace !== true) throw new HttpConfigurationError(`Axios client '${key}' is already defined.`, { code: 'AXIOS_CLIENT_DUPLICATE' });
    this.definitions.set(key, { ...options });
    if (settings.replace && this.clients.has(key)) { void this.clients.get(key).close(); this.clients.delete(key); }
    return this;
  }

  extend(driver, factory, options = {}) {
    if (typeof factory !== 'function') throw new TypeError('Axios manager extension factory must be a function.');
    const key = String(driver);
    if (this.factories.has(key) && options.replace !== true) throw new HttpConfigurationError(`Axios client driver '${key}' is already registered.`, { code: 'AXIOS_DRIVER_DUPLICATE' });
    this.factories.set(key, factory);
    return this;
  }

  client(name = this.defaultName) {
    if (this.closed) throw new HttpConfigurationError('Axios manager is closed.', { code: 'AXIOS_MANAGER_CLOSED' });
    const key = String(name || this.defaultName);
    if (this.clients.has(key)) return this.clients.get(key);
    const definition = this.definitions.get(key) || (key === this.defaultName ? {} : null);
    if (definition == null) throw new HttpConfigurationError(`Axios client '${key}' is not defined.`, { code: 'AXIOS_CLIENT_NOT_DEFINED' });
    const driver = definition.driver || 'http';
    const config = new AxiosConfiguration(deepMerge(this.configuration.value, definition, { clients: {}, profile: definition.profile || this.configuration.value.profile }));
    const factory = this.factories.get(driver);
    const client = factory
      ? factory({ name: key, configuration: config, manager: this, definition })
      : new HttpClient({ name: key, configuration: config, logger: this.shared.logger, events: this.shared.events });
    if (!client || typeof client.request !== 'function') throw new HttpConfigurationError(`Axios driver '${driver}' did not create an HTTP client.`, { code: 'AXIOS_DRIVER_INVALID' });
    this.clients.set(key, client);
    return client;
  }

  default() { return this.client(this.defaultName); }
  has(name) { return this.clients.has(String(name)) || this.definitions.has(String(name)); }
  names() { return Array.from(new Set([this.defaultName, ...this.definitions.keys(), ...this.clients.keys()])); }
  forget(name, options = {}) { const key = String(name); const client = this.clients.get(key); this.clients.delete(key); if (client && options.close !== false) void client.close(); return !!client; }
  diagnostics() { return { closed: this.closed, default: this.defaultName, definitions: [...this.definitions.keys()], clients: Object.fromEntries(Array.from(this.clients, ([name, client]) => [name, client.diagnostics()])) }; }
  health() { const entries = Object.fromEntries(Array.from(this.clients, ([name, client]) => [name, client.health.check()])); return { ok: Object.values(entries).every((entry) => entry.ok), default: this.defaultName, clients: entries }; }
  async close(options = {}) { if (this.closed) return; this.closed = true; await Promise.allSettled(Array.from(this.clients.values(), (client) => client.close(options))); this.clients.clear(); }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export function createAxiosManager(options = {}) { return new AxiosManager(options); }
