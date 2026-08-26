'use strict';

import { ConfigError } from '../errors/ConfigError.js';
import { safeClone } from '../internal/primitives.js';

function timeoutPromise(promise, timeoutMs, label) {
  if (!(timeoutMs > 0)) return Promise.resolve(promise);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new ConfigError(`${label} exceeded ${timeoutMs}ms`, { code: 'CONFIG_PLUGIN_TIMEOUT', stage: 'plugin' })), timeoutMs);
    Promise.resolve(promise).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function normalizeHooks(hooks) {
  if (!hooks) return [];
  if (Array.isArray(hooks)) return hooks.filter((hook) => hook && typeof hook.handler === 'function');
  if (typeof hooks === 'object') {
    return Object.entries(hooks).flatMap(([name, definition]) => {
      if (typeof definition === 'function') return [{ name, handler: definition }];
      if (definition && typeof definition.handler === 'function') return [{ name, ...definition }];
      return [];
    });
  }
  throw new TypeError('plugin hooks must be an object map or array');
}

function normalizePlugin(plugin, options = {}) {
  if (!plugin) throw new TypeError('plugin required');
  if (typeof plugin === 'function' && plugin.prototype?.install) plugin = new plugin(options);
  let normalized;
  if (typeof plugin === 'function') {
    normalized = { name: options.name || plugin.name || 'anonymous-plugin', version: options.version || '0.0.0', setup: plugin, raw: plugin };
  } else if (typeof plugin.install === 'function' && !plugin.setup) {
    normalized = { ...plugin, name: plugin.name || plugin.constructor?.name || options.name || 'plugin', setup: (context) => plugin.install(context.service || context.kernel, options), raw: plugin };
  } else {
    normalized = { ...plugin, name: plugin.name || plugin.constructor?.name || options.name || 'plugin', raw: plugin };
  }
  normalized.hooks = normalizeHooks(normalized.hooks);
  return normalized;
}

export class PluginManager {
  constructor(serviceOrOptions = {}, maybeOptions = {}) {
    const looksLikeService = serviceOrOptions && typeof serviceOrOptions === 'object'
      && (typeof serviceOrOptions.namespace === 'function'
        || typeof serviceOrOptions.get === 'function'
        || typeof serviceOrOptions.emit === 'function');
    const options = looksLikeService ? maybeOptions : serviceOrOptions;
    this.service = looksLikeService ? serviceOrOptions : options.service || null;
    this.options = {
      duplicate: options.duplicate || 'replace',
      errorPolicy: options.errorPolicy || 'isolate',
      timeoutMs: Math.max(0, Number(options.timeoutMs || 10_000)),
    };
    this.duplicate = this.options.duplicate;
    this.errorPolicy = this.options.errorPolicy;
    this.timeoutMs = this.options.timeoutMs;
    this.plugins = new Map();
    this.hooks = new Map();
    this.started = false;
  }

  configure(options = {}) {
    if (options.duplicate) this.duplicate = this.options.duplicate = options.duplicate;
    if (options.errorPolicy) this.errorPolicy = this.options.errorPolicy = options.errorPolicy;
    if (options.timeoutMs !== undefined) this.timeoutMs = this.options.timeoutMs = Math.max(0, Number(options.timeoutMs || 0));
    return this;
  }

  /**
   * Register a plugin whose legacy install() step has already run. This keeps
   * compatibility APIs synchronous while still giving start/stop/dispose
   * ownership to the enterprise lifecycle manager.
   */
  track(plugin, options = {}) {
    const normalized = normalizePlugin(plugin, options);
    const name = String(normalized.name);
    const existing = this.plugins.get(name);
    if (existing) {
      if (this.duplicate === 'reject') throw new ConfigError(`Plugin already installed: ${name}`, { code: 'CONFIG_PLUGIN_DUPLICATE', stage: 'plugin' });
      if (this.duplicate === 'ignore') return name;
      for (const remove of existing.ownedHooks || []) remove();
      this.plugins.delete(name);
    }
    for (const dependency of normalized.dependencies || []) {
      if (!this.plugins.has(dependency)) throw new ConfigError(`Plugin ${name} requires ${dependency}`, { code: 'CONFIG_PLUGIN_DEPENDENCY_MISSING', stage: 'plugin' });
    }
    for (const conflict of normalized.conflicts || []) {
      if (this.plugins.has(conflict)) throw new ConfigError(`Plugin ${name} conflicts with ${conflict}`, { code: 'CONFIG_PLUGIN_CONFLICT', stage: 'plugin' });
    }
    const record = { plugin: normalized, state: this.started ? 'started' : 'installed', api: options.api, ownedHooks: [], installedAt: new Date().toISOString(), legacyInstalled: true };
    this.plugins.set(name, record);
    for (const hook of normalizeHooks(normalized.hooks)) {
      if (!hook || typeof hook.handler !== 'function') continue;
      record.ownedHooks.push(this.on(hook.name, hook.handler, { plugin: name, priority: hook.priority, timeoutMs: hook.timeoutMs, errorPolicy: hook.errorPolicy }));
    }
    if (this.started && normalized.start) {
      void timeoutPromise(normalized.start({ service: this.service, kernel: this.service, api: record.api }), this.timeoutMs, `Plugin ${name} start`)
        .catch((error) => { record.state = 'failed'; this.service?._emitError?.(error); });
    }
    return name;
  }

  async install(plugin, context = {}, options = {}) {
    context = { service: this.service, kernel: this.service, ...context };
    const normalized = normalizePlugin(plugin, options);
    const name = String(normalized.name);
    if (this.plugins.has(name)) {
      if (this.duplicate === 'reject') throw new ConfigError(`Plugin already installed: ${name}`, { code: 'CONFIG_PLUGIN_DUPLICATE', stage: 'plugin' });
      if (this.duplicate === 'ignore') return this.plugins.get(name).api;
      await this.uninstall(name, context);
    }
    for (const dependency of normalized.dependencies || []) {
      if (!this.plugins.has(dependency)) throw new ConfigError(`Plugin ${name} requires ${dependency}`, { code: 'CONFIG_PLUGIN_DEPENDENCY_MISSING', stage: 'plugin' });
    }
    for (const conflict of normalized.conflicts || []) {
      if (this.plugins.has(conflict)) throw new ConfigError(`Plugin ${name} conflicts with ${conflict}`, { code: 'CONFIG_PLUGIN_CONFLICT', stage: 'plugin' });
    }
    const record = { plugin: normalized, state: 'installing', api: undefined, ownedHooks: [], installedAt: new Date().toISOString() };
    this.plugins.set(name, record);
    try {
      record.api = normalized.setup ? await timeoutPromise(normalized.setup({ ...context, plugin: normalized }), options.timeoutMs ?? this.timeoutMs, `Plugin ${name} setup`) : undefined;
      for (const hook of normalizeHooks(normalized.hooks)) record.ownedHooks.push(this.on(hook.name, hook.handler, { plugin: name, priority: hook.priority, timeoutMs: hook.timeoutMs, errorPolicy: hook.errorPolicy }));
      record.state = 'installed';
      if (this.started && normalized.start) await timeoutPromise(normalized.start({ ...context, api: record.api }), options.timeoutMs ?? this.timeoutMs, `Plugin ${name} start`);
      return record.api;
    } catch (error) {
      this.plugins.delete(name);
      throw error;
    }
  }

  on(name, handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('plugin hook handler must be a function');
    const key = String(name);
    const entry = { handler, priority: Number(options.priority || 0), plugin: options.plugin || null, timeoutMs: options.timeoutMs, errorPolicy: options.errorPolicy };
    const list = this.hooks.get(key) || [];
    list.push(entry);
    list.sort((left, right) => right.priority - left.priority);
    this.hooks.set(key, list);
    return () => {
      const current = this.hooks.get(key) || [];
      const index = current.indexOf(entry);
      if (index !== -1) current.splice(index, 1);
      if (!current.length) this.hooks.delete(key);
    };
  }

  async run(name, payload, context = {}) {
    const results = [];
    for (const entry of this.hooks.get(String(name)) || []) {
      try {
        results.push(await timeoutPromise(entry.handler(payload, { ...context, hook: name, plugin: entry.plugin }), entry.timeoutMs ?? this.timeoutMs, `Hook ${name}`));
      } catch (error) {
        const policy = entry.errorPolicy || this.errorPolicy;
        context.diagnostics?.error?.(error, { hook: name, plugin: entry.plugin });
        if (policy === 'propagate') throw error;
      }
    }
    return results;
  }

  async start(context = {}) {
    context = { service: this.service, kernel: this.service, ...context };
    if (this.started) return this;
    for (const record of this.plugins.values()) {
      if (record.plugin.start) await timeoutPromise(record.plugin.start({ ...context, api: record.api }), this.timeoutMs, `Plugin ${record.plugin.name} start`);
      record.state = 'started';
    }
    this.started = true;
    return this;
  }

  async uninstall(name, context = {}) {
    context = { service: this.service, kernel: this.service, ...context };
    const record = this.plugins.get(String(name));
    if (!record) return false;
    for (const remove of record.ownedHooks.splice(0)) remove();
    try { if (record.plugin.stop) await timeoutPromise(record.plugin.stop({ ...context, api: record.api }), this.timeoutMs, `Plugin ${record.plugin.name} stop`); }
    finally {
      if (record.plugin.dispose) await timeoutPromise(record.plugin.dispose({ ...context, api: record.api }), this.timeoutMs, `Plugin ${record.plugin.name} dispose`);
      this.plugins.delete(String(name));
    }
    return true;
  }

  async close(context = {}) {
    for (const name of Array.from(this.plugins.keys()).reverse()) await this.uninstall(name, context);
    this.started = false;
  }

  startAll(context = {}) { return this.start(context); }
  closeAll(context = {}) { return this.close(context); }
  remove(name, context = {}) { return this.uninstall(name, context); }
  list() { return this.snapshot().plugins.map((plugin) => ({ ...plugin })); }

  snapshot() {
    return Object.freeze({
      started: this.started,
      plugins: Object.freeze(Array.from(this.plugins.values(), (record) => Object.freeze({ name: record.plugin.name, version: record.plugin.version || null, state: record.state, capabilities: safeClone(record.plugin.capabilities || []) }))),
      hooks: Object.freeze(Object.fromEntries(Array.from(this.hooks.entries(), ([name, entries]) => [name, entries.length]))),
    });
  }
}

export default PluginManager;
