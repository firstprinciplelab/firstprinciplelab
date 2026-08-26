'use strict';

import { ColorsPluginError, PluginConflictError } from '../foundation/errors.js';

function isRuntime(value) {
  return !!(value && typeof value === 'object' && value.config && value.hooks && value.metrics);
}

function pluginName(plugin, options = {}) {
  return String(options.name || plugin?.name || plugin?.constructor?.pluginName || plugin?.constructor?.name || '').trim();
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function normalizeConstraint(value) {
  if (!value) return null;
  return String(value).trim();
}

function satisfiesApiVersion(current, constraint) {
  if (!constraint || constraint === '*' || constraint === 'latest') return true;
  const major = String(current || '2').match(/\d+/)?.[0] || '2';
  const requested = String(constraint).match(/\d+/)?.[0];
  if (!requested) return true;
  return major === requested;
}


function normalizeBatchEntry(entry, sharedOptions = {}, index = 0) {
  let plugin = entry;
  let options = { ...sharedOptions };

  if (Array.isArray(entry)) {
    [plugin] = entry;
    options = { ...sharedOptions, ...(entry[1] || {}) };
  } else if (entry && typeof entry === 'object' && Object.prototype.hasOwnProperty.call(entry, 'plugin')) {
    plugin = entry.plugin;
    options = { ...sharedOptions, ...(entry.options || {}) };
  }

  const name = pluginName(plugin, options) || `anonymous-batch-${index + 1}`;
  return {
    index,
    name,
    plugin,
    options,
    priority: Number(options.priority ?? options.order ?? plugin?.priority ?? plugin?.order) || 0,
    before: asArray(options.before || plugin?.before).map(String),
    after: asArray(options.after || plugin?.after).map(String),
    requires: asArray(options.requires || plugin?.requires).map(String),
  };
}

function orderedPluginEntries(entries, existingNames = new Set()) {
  const nodes = new Map();
  for (const entry of entries) {
    if (nodes.has(entry.name)) {
      throw new PluginConflictError(entry.name);
    }
    nodes.set(entry.name, entry);
  }

  const outgoing = new Map();
  const incoming = new Map();
  for (const name of nodes.keys()) {
    outgoing.set(name, new Set());
    incoming.set(name, 0);
  }

  const addEdge = (from, to) => {
    if (from === to) {
      throw new ColorsPluginError(`Plugin ordering for '${from}' contains a self-reference.`, {
        code: 'COLORS_PLUGIN_ORDERING_CYCLE',
        details: { cycle: [from] },
      });
    }
    if (!nodes.has(from) || !nodes.has(to)) return;
    const set = outgoing.get(from);
    if (set.has(to)) return;
    set.add(to);
    incoming.set(to, incoming.get(to) + 1);
  };

  for (const entry of entries) {
    for (const dependency of entry.requires) {
      if (nodes.has(dependency)) addEdge(dependency, entry.name);
      else if (!existingNames.has(dependency)) {
        throw new ColorsPluginError(`Plugin '${entry.name}' is missing dependencies: ${dependency}.`, {
          code: 'COLORS_PLUGIN_DEPENDENCY_MISSING',
          details: { name: entry.name, missing: [dependency] },
        });
      }
    }
    for (const target of entry.before) {
      if (nodes.has(target)) addEdge(entry.name, target);
      else if (existingNames.has(target)) {
        throw new ColorsPluginError(`Plugin '${entry.name}' cannot run before already-registered plugin '${target}'.`, {
          code: 'COLORS_PLUGIN_ORDERING_IMPOSSIBLE',
          details: { name: entry.name, before: target },
        });
      }
    }
    for (const target of entry.after) {
      if (nodes.has(target)) addEdge(target, entry.name);
      // An absent optional ordering target is intentionally ignored. Use
      // `requires` when the target is mandatory.
    }
  }

  const compare = (a, b) => (a.priority - b.priority) || (a.index - b.index) || a.name.localeCompare(b.name);
  const ready = entries.filter((entry) => incoming.get(entry.name) === 0).sort(compare);
  const ordered = [];

  while (ready.length) {
    const current = ready.shift();
    ordered.push(current);
    for (const target of outgoing.get(current.name)) {
      incoming.set(target, incoming.get(target) - 1);
      if (incoming.get(target) === 0) {
        ready.push(nodes.get(target));
        ready.sort(compare);
      }
    }
  }

  if (ordered.length !== entries.length) {
    const cycle = entries.filter((entry) => incoming.get(entry.name) > 0).map((entry) => entry.name);
    throw new ColorsPluginError(`Plugin ordering contains a cycle: ${cycle.join(' -> ')}.`, {
      code: 'COLORS_PLUGIN_ORDERING_CYCLE',
      details: { cycle },
    });
  }

  return ordered;
}

export class PluginManager {
  constructor(runtimeOrOptions = {}, maybeOptions = {}) {
    this.runtime = isRuntime(runtimeOrOptions) ? runtimeOrOptions : runtimeOrOptions.runtime || null;
    const options = isRuntime(runtimeOrOptions) ? (maybeOptions || {}) : (runtimeOrOptions || {});
    this.contextFactory = typeof options.context === 'function' ? options.context : (() => options.context || null);
    this.hooks = options.hooks || this.runtime?.hooks || null;
    this.metrics = options.metrics || this.runtime?.metrics || null;
    this.duplicate = options.duplicate || options.conflict || 'reject';
    this.apiVersion = options.apiVersion || '2';
    this._plugins = new Map();
    this._seq = 0;
    this._closed = false;
  }

  use(plugin, options = {}) {
    if (this._closed) throw new ColorsPluginError('Plugin manager is closed.', { code: 'COLORS_PLUGIN_MANAGER_CLOSED' });
    if (!plugin || (typeof plugin !== 'function' && typeof plugin !== 'object')) {
      throw new ColorsPluginError('Colors.use(plugin) requires a function or plugin object.', { code: 'COLORS_PLUGIN_INVALID' });
    }

    const name = pluginName(plugin, options) || `anonymous-${this._seq + 1}`;
    const existing = this._plugins.get(name);
    const policy = options.duplicate || options.conflict || this.duplicate;

    if (existing) {
      if (policy === 'reuse') return existing.handle;
      if (policy === 'replace') void existing.handle.dispose();
      else throw new PluginConflictError(name);
    }

    const compatibility = normalizeConstraint(options.colorsApi || plugin.colorsApi || plugin.apiVersion);
    if (!satisfiesApiVersion(this.apiVersion, compatibility)) {
      throw new ColorsPluginError(`Plugin '${name}' requires RawNode Colors API '${compatibility}', but runtime API is '${this.apiVersion}'.`, {
        code: 'COLORS_PLUGIN_INCOMPATIBLE',
        details: { name, required: compatibility, current: this.apiVersion },
      });
    }

    const missing = asArray(options.requires || plugin.requires).filter((dependency) => !this._plugins.has(String(dependency)));
    if (missing.length) {
      throw new ColorsPluginError(`Plugin '${name}' is missing dependencies: ${missing.join(', ')}.`, {
        code: 'COLORS_PLUGIN_DEPENDENCY_MISSING',
        details: { name, missing },
      });
    }

    const id = ++this._seq;
    const disposers = [];
    const record = {
      id,
      name,
      version: String(options.version || plugin.version || '0.0.0'),
      priority: Number(options.priority ?? options.order ?? plugin.priority ?? plugin.order) || 0,
      before: Object.freeze(asArray(options.before || plugin.before).map(String)),
      after: Object.freeze(asArray(options.after || plugin.after).map(String)),
      requires: Object.freeze(asArray(options.requires || plugin.requires).map(String)),
      plugin,
      options: Object.freeze({ ...options }),
      state: 'registering',
      error: null,
      registeredAt: Date.now(),
      disposedAt: null,
      handle: null,
      ready: null,
      disposers,
    };

    const context = this._context(record);
    let resolveReady;
    let rejectReady;
    const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    // Avoid unhandled rejection noise when a consumer intentionally uses sync use().
    ready.catch(() => {});

    const handle = Object.freeze({
      id,
      name,
      version: record.version,
      ready,
      get state() { return record.state; },
      get error() { return record.error; },
      dispose: () => this._disposeRecord(record),
      snapshot: () => this._snapshotRecord(record),
    });
    record.handle = handle;
    record.ready = ready;
    this._plugins.set(name, record);

    const complete = async () => {
      try {
        const facade = this._facade(context);
        let result;
        if (typeof plugin === 'function') result = plugin(facade, options, context);
        else if (typeof plugin.register === 'function') result = plugin.register(facade, options, context);
        else throw new ColorsPluginError(`Plugin '${name}' does not expose register().`, { code: 'COLORS_PLUGIN_INVALID' });

        result = await result;
        if (typeof result === 'function' && !disposers.includes(result)) disposers.push(result);
        else if (result && typeof result.dispose === 'function') disposers.push(() => result.dispose());

        if (typeof plugin.boot === 'function') {
          record.state = 'booting';
          const bootResult = await plugin.boot(facade, options, context);
          if (typeof bootResult === 'function' && !disposers.includes(bootResult)) disposers.push(bootResult);
          else if (bootResult && typeof bootResult.dispose === 'function') disposers.push(() => bootResult.dispose());
        }

        if (typeof plugin.dispose === 'function') disposers.push(() => plugin.dispose(facade, options, context));
        record.state = 'ready';
        this.metrics?.increment?.('plugins_registered_total', 1, { name });
        this.hooks?.emitSync?.('pluginRegistered', this._snapshotRecord(record));
        resolveReady(handle);
        return handle;
      } catch (error) {
        record.state = 'failed';
        record.error = error;
        this.metrics?.recordError?.(error, 'plugin.register');
        this.hooks?.emitSync?.('pluginFailed', error, this._snapshotRecord(record));
        rejectReady(error);
        if (options.rollbackOnFailure !== false) await this._disposeRecord(record, { preserveFailure: true });
        throw error;
      }
    };

    // Start registration immediately, but keep the public sync API.
    void complete().catch(() => {});
    return handle;
  }

  async useAsync(plugin, options = {}) {
    const handle = this.use(plugin, options);
    await handle.ready;
    return handle;
  }


  plan(entries = [], options = {}) {
    const normalized = asArray(entries).map((entry, index) => normalizeBatchEntry(entry, options, index));
    const ordered = orderedPluginEntries(normalized, new Set(this._plugins.keys()));
    return Object.freeze({
      order: Object.freeze(ordered.map((entry) => entry.name)),
      entries: Object.freeze(ordered.map((entry) => Object.freeze({
        name: entry.name,
        priority: entry.priority,
        before: Object.freeze(entry.before.slice()),
        after: Object.freeze(entry.after.slice()),
        requires: Object.freeze(entry.requires.slice()),
      }))),
    });
  }

  async useAll(entries = [], options = {}) {
    if (this._closed) throw new ColorsPluginError('Plugin manager is closed.', { code: 'COLORS_PLUGIN_MANAGER_CLOSED' });
    const normalized = asArray(entries).map((entry, index) => normalizeBatchEntry(entry, options, index));
    const ordered = orderedPluginEntries(normalized, new Set(this._plugins.keys()));
    const handles = [];
    const installed = [];

    try {
      for (const entry of ordered) {
        const previous = this._plugins.get(entry.name) || null;
        const handle = await this.useAsync(entry.plugin, { ...entry.options, name: entry.name });
        handles.push(handle);
        if (!previous || this._plugins.get(entry.name)?.handle !== previous.handle) installed.push(handle);
      }
      return Object.freeze(handles.slice());
    } catch (error) {
      if (options.rollbackOnFailure !== false) {
        const rollbackErrors = [];
        for (const handle of installed.reverse()) {
          try { await handle.dispose(); }
          catch (rollbackError) { rollbackErrors.push(rollbackError); }
        }
        if (rollbackErrors.length) {
          throw new AggregateError([error, ...rollbackErrors], 'Plugin batch registration and rollback failed.');
        }
      }
      throw error;
    }
  }

  get(name) {
    return this._plugins.get(String(name))?.handle || null;
  }

  has(name) {
    return this._plugins.has(String(name));
  }

  list() {
    return Array.from(this._plugins.values(), (record) => this._snapshotRecord(record));
  }

  async dispose(name = undefined) {
    if (name !== undefined) {
      const record = this._plugins.get(String(name));
      return record ? this._disposeRecord(record) : false;
    }

    let records = Array.from(this._plugins.values());
    try {
      const planned = orderedPluginEntries(
        records.map((record, index) => ({ ...record, index, requires: Array.from(record.requires || []) })),
        new Set(),
      );
      records = planned.reverse();
    } catch {
      records.sort((a, b) => (a.priority - b.priority) || (a.id - b.id)).reverse();
    }
    const errors = [];
    for (const record of records) {
      try { await this._disposeRecord(record); }
      catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'One or more RawNode Colors plugins failed to dispose.');
    return true;
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    await this.dispose();
  }

  _context(record) {
    const runtime = this.runtime;
    let baseContext = null;
    try { baseContext = this.contextFactory?.() || null; } catch {}
    const on = (event, listener, options = {}) => {
      const off = this.hooks?.on?.(event, listener, { ...options, owner: record.name });
      if (off) record.disposers.push(off);
      return off;
    };

    return Object.freeze({
      id: record.id,
      name: record.name,
      version: record.version,
      priority: record.priority,
      before: record.before,
      after: record.after,
      requires: record.requires,
      options: record.options,
      ...(baseContext || {}),
      runtime: runtime || baseContext?.runtime || null,
      colors: runtime?.root || baseContext?.colors || null,
      config: runtime?.config || baseContext?.config || null,
      metrics: this.metrics || baseContext?.metrics || null,
      hooks: this.hooks || baseContext?.hooks || null,
      security: runtime?.security || baseContext?.security || null,
      themes: runtime?.themes || baseContext?.themes || null,
      dataSources: runtime?.dataSources || baseContext?.dataSources || null,
      terminal: (...args) => runtime
        ? runtime.terminal(...args)
        : baseContext?.terminal?.(...args),
      on,
      once: (event, listener, options = {}) => {
        const off = this.hooks?.once?.(event, listener, { ...options, owner: record.name });
        if (off) record.disposers.push(off);
        return off;
      },
      alias: (name, style) => {
        if (!runtime) return null;
        const key = String(name || '').trim();
        const previous = runtime.aliases.get(key);
        runtime.alias(key, style);
        const installed = runtime.aliases.get(key);
        record.disposers.push(() => {
          if (runtime.aliases.get(key) !== installed) return false;
          runtime.removeAlias(key, installed);
          if (previous) runtime.alias(key, previous);
          return true;
        });
        return runtime.root;
      },
      defineTheme: (name, definition, options = {}) => {
        if (!runtime) return null;
        const key = String(name || '').trim();
        const previous = runtime.themes.get(key);
        const previousActive = runtime.themes.active;
        const installed = runtime.themes.define(key, definition, options);
        record.disposers.push(() => {
          if (runtime.themes.get(key) !== installed) return false;
          if (previous) {
            runtime.themes.define(key, previous, { active: previousActive === key });
          } else {
            runtime.themes.remove(key, { fallback: previousActive || 'default' });
          }
          if (previousActive && runtime.themes.has(previousActive)) runtime.themes.use(previousActive);
          return true;
        });
        return installed;
      },
      registerRenderer: (name, renderer) => {
        const off = runtime?.registerRenderer?.(name, renderer);
        if (off) record.disposers.push(off);
        return off;
      },
      registerDataSource: (name, source) => {
        runtime?.dataSources?.set?.(name, source);
        const off = async () => runtime?.dataSources?.remove?.(name, { close: true, expected: source });
        record.disposers.push(off);
        return source;
      },
      onDispose: (callback) => {
        if (typeof callback === 'function') record.disposers.push(callback);
        return callback;
      },
      disposeWith: (resource) => {
        if (typeof resource === 'function') record.disposers.push(resource);
        else if (resource && typeof resource[Symbol.asyncDispose] === 'function') record.disposers.push(() => resource[Symbol.asyncDispose]());
        else if (resource && typeof resource[Symbol.dispose] === 'function') record.disposers.push(() => resource[Symbol.dispose]());
        else if (resource && typeof resource.dispose === 'function') record.disposers.push(() => resource.dispose());
        else if (resource && typeof resource.close === 'function') record.disposers.push(() => resource.close());
        return resource;
      },
    });
  }

  _facade(context) {
    const colors = context.colors;
    if (typeof colors !== 'function') return context;

    // Do not proxy the Colors function directly: its compatibility surface has
    // locked data properties, so substituting context values could violate
    // JavaScript Proxy invariants. A tiny callable wrapper has no such conflict
    // and still forwards every historical Colors property.
    const callable = function rawNodeColorsPluginContext(...args) {
      return Reflect.apply(colors, this, args);
    };

    return new Proxy(callable, {
      apply(_target, thisArg, args) {
        return Reflect.apply(colors, thisArg, args);
      },
      get(_target, property) {
        if (Object.prototype.hasOwnProperty.call(context, property)) return context[property];
        return Reflect.get(colors, property, colors);
      },
      set(_target, property, value) {
        return Reflect.set(colors, property, value, colors);
      },
      has(_target, property) {
        return Object.prototype.hasOwnProperty.call(context, property) || Reflect.has(colors, property);
      },
      ownKeys(target) {
        return Array.from(new Set([
          ...Reflect.ownKeys(target),
          ...Reflect.ownKeys(colors),
          ...Reflect.ownKeys(context),
        ]));
      },
      getOwnPropertyDescriptor(target, property) {
        const targetDescriptor = Reflect.getOwnPropertyDescriptor(target, property);
        if (targetDescriptor && targetDescriptor.configurable === false) return targetDescriptor;
        if (Object.prototype.hasOwnProperty.call(context, property)) {
          return { configurable: true, enumerable: true, writable: false, value: context[property] };
        }
        const descriptor = Reflect.getOwnPropertyDescriptor(colors, property);
        return descriptor ? { ...descriptor, configurable: true } : targetDescriptor;
      },
    });
  }

  async _disposeRecord(record, options = {}) {
    if (!record || record.state === 'disposed' || record.state === 'disposing') return false;
    const previousState = record.state;
    record.state = 'disposing';
    const errors = [];
    for (let index = record.disposers.length - 1; index >= 0; index--) {
      try { await record.disposers[index](); }
      catch (error) { errors.push(error); this.metrics?.recordError?.(error, 'plugin.dispose'); }
    }
    record.disposers.length = 0;
    if (this._plugins.get(record.name) === record) this._plugins.delete(record.name);
    record.disposedAt = Date.now();
    record.state = options.preserveFailure && previousState === 'failed' ? 'failed' : 'disposed';
    this.metrics?.increment?.('plugins_disposed_total', 1, { name: record.name });
    this.hooks?.emitSync?.('pluginDisposed', this._snapshotRecord(record));
    if (errors.length && this.runtime?.config?.get?.('profile') === 'strict') {
      throw new AggregateError(errors, `Plugin '${record.name}' disposal failed.`);
    }
    return true;
  }

  _snapshotRecord(record) {
    return Object.freeze({
      id: record.id,
      name: record.name,
      version: record.version,
      priority: record.priority,
      before: record.before,
      after: record.after,
      requires: record.requires,
      state: record.state,
      error: record.error ? { name: record.error.name, code: record.error.code, message: record.error.message } : null,
      registeredAt: record.registeredAt,
      disposedAt: record.disposedAt,
    });
  }
}

export default PluginManager;
