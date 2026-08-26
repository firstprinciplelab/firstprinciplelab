'use strict';

import { hashError, normalizeHashError } from '../errors/HashError.js';

export class PluginManager {
  constructor(runtime, options = {}) {
    this.runtime = runtime;
    this.duplicate = options.duplicate || 'reject';
    this.plugins = new Map();
  }

  use(plugin, options = {}) {
    const prepared = this._prepare(plugin, options);
    if (!prepared) return this.runtime;
    const result = prepared.setup(this.runtime, options);
    if (result && typeof result.then === 'function') {
      throw hashError('HashConfigurationError', `Hash plugin '${prepared.name}' returned a Promise; register it with useAsync()`);
    }
    this._commit(prepared, result, options);
    return this.runtime;
  }

  async useAsync(plugin, options = {}) {
    const prepared = this._prepare(plugin, options);
    if (!prepared) return this.runtime;
    const result = await prepared.setup(this.runtime, options);
    this._commit(prepared, result, options);
    return this.runtime;
  }

  remove(nameOrPlugin) {
    const entry = this._find(nameOrPlugin);
    if (!entry) return false;
    this.plugins.delete(entry.name);
    try {
      const result = entry.dispose?.();
      result?.catch?.((error) => this.runtime.reportError?.(error, { operation: 'plugin.dispose', plugin: entry.name }));
    } catch (error) {
      void this.runtime.reportError?.(error, { operation: 'plugin.dispose', plugin: entry.name });
    }
    return true;
  }

  async removeAsync(nameOrPlugin) {
    const entry = this._find(nameOrPlugin);
    if (!entry) return false;
    this.plugins.delete(entry.name);
    try { await entry.dispose?.(); }
    catch (error) { await this.runtime.reportError?.(error, { operation: 'plugin.dispose', plugin: entry.name }); }
    return true;
  }

  has(name) { return this.plugins.has(String(name)); }
  get(name) { return this.plugins.get(String(name)) || null; }

  snapshot() {
    return Object.freeze(Array.from(this.plugins.values(), ({ name, version, capabilities, requires }) => Object.freeze({
      name,
      version,
      capabilities: Object.freeze(capabilities.slice()),
      requires: Object.freeze(requires.slice()),
    })));
  }

  async dispose() {
    for (const entry of Array.from(this.plugins.values()).reverse()) {
      try { await entry.dispose?.(); }
      catch (error) { await this.runtime.reportError?.(error, { operation: 'plugin.dispose', plugin: entry.name }); }
    }
    this.plugins.clear();
  }

  _prepare(plugin, options) {
    if (!plugin) return null;
    const setup = typeof plugin === 'function' ? plugin : plugin.setup || plugin.register;
    if (typeof setup !== 'function') throw new TypeError('Hash plugin must be a function or expose setup()');
    const name = String(options.name || plugin.pluginName || plugin.name || setup.name || `anonymous-${this.plugins.size + 1}`);
    const existing = this.plugins.get(name);
    if (existing) {
      if (this.duplicate === 'ignore') return null;
      if (this.duplicate === 'replace') this.remove(name);
      else throw hashError('HashConfigurationError', `Hash plugin '${name}' is already registered`);
    }

    const requires = normalizeList(options.requires || plugin.requires);
    this._assertRequirements(name, requires);
    return {
      name,
      setup,
      plugin,
      version: String(options.version || plugin.version || '') || null,
      capabilities: normalizeList(options.capabilities || plugin.capabilities),
      requires,
    };
  }

  _commit(prepared, result, options) {
    const dispose = typeof result === 'function' ? result : result?.dispose;
    const capabilities = normalizeList(result?.capabilities || prepared.capabilities);
    this.plugins.set(prepared.name, {
      ...prepared,
      capabilities,
      dispose: typeof dispose === 'function' ? dispose : null,
      metadata: Object.freeze({ ...(options.metadata || result?.metadata || {}) }),
    });
  }

  _find(nameOrPlugin) {
    return Array.from(this.plugins.values()).find((candidate) => candidate.name === nameOrPlugin || candidate.plugin === nameOrPlugin) || null;
  }

  _assertRequirements(name, requires) {
    if (!requires.length) return;
    const capabilities = this.runtime.capabilities?.() || {};
    for (const requirement of requires) {
      if (!hasCapability(capabilities, requirement)) {
        throw hashError('HashConfigurationError', `Hash plugin '${name}' requires unavailable capability '${requirement}'`);
      }
    }
  }
}

function normalizeList(value) {
  if (value == null || value === false) return [];
  const list = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(list.map((entry) => String(entry).trim()).filter(Boolean)));
}

function hasCapability(root, path) {
  let current = root;
  for (const segment of String(path).split('.')) {
    if (current == null || !Object.prototype.hasOwnProperty.call(current, segment)) return false;
    current = current[segment];
  }
  return current === true || (Array.isArray(current) ? current.length > 0 : current != null && current !== false);
}

export default PluginManager;
