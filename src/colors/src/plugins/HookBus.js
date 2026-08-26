'use strict';

let listenerId = 0;

function compareListeners(a, b) {
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.id - b.id;
}

/**
 * Instance-scoped lifecycle hook bus.
 *
 * Synchronous and asynchronous dispatch are intentionally separate. This keeps
 * the style hot path allocation-light and prevents an async hook from silently
 * changing a synchronous color call into a Promise.
 */
export class HookBus {
  constructor(options = {}, metrics = null) {
    this.errorPolicy = options?.errorPolicy || 'isolate';
    this.onError = typeof options?.onError === 'function' ? options.onError : null;
    this.maxDepth = Number.isFinite(options?.maxDepth) ? Math.max(1, options.maxDepth) : 32;
    this.metrics = metrics || options?.metrics || null;
    this._listeners = new Map();
    this._depth = 0;
  }

  on(name, listener, options = {}) {
    if (typeof listener !== 'function') throw new TypeError('Hook listener must be a function.');
    const event = String(name);
    const rec = {
      id: ++listenerId,
      listener,
      priority: Number(options.priority) || 0,
      once: options.once === true,
      owner: options.owner || options.plugin || null,
    };
    const list = this._listeners.get(event) || [];
    list.push(rec);
    list.sort(compareListeners);
    this._listeners.set(event, list);
    return () => this.off(event, rec.id);
  }

  once(name, listener, options = {}) {
    return this.on(name, listener, { ...options, once: true });
  }

  off(name, listenerOrId) {
    const event = String(name);
    const list = this._listeners.get(event);
    if (!list) return false;
    const next = list.filter((rec) => rec.id !== listenerOrId && rec.listener !== listenerOrId);
    if (next.length) this._listeners.set(event, next);
    else this._listeners.delete(event);
    return next.length !== list.length;
  }

  register(definition = {}, options = {}) {
    const disposers = [];
    for (const [name, value] of Object.entries(definition || {})) {
      for (const listener of (Array.isArray(value) ? value : [value])) {
        if (typeof listener === 'function') disposers.push(this.on(name, listener, options));
      }
    }
    return () => {
      let changed = false;
      for (const dispose of disposers) changed = dispose() || changed;
      return changed;
    };
  }

  hooks(definition = {}, options = {}) {
    return this.register(definition, options);
  }

  clear(name = undefined) {
    if (name === undefined) this._listeners.clear();
    else this._listeners.delete(String(name));
  }

  listeners(name) {
    return (this._listeners.get(String(name)) || []).map((rec) => rec.listener);
  }

  listenerCount(name) {
    return this._listeners.get(String(name))?.length || 0;
  }

  emitSync(name, ...args) {
    const event = String(name);
    const list = (this._listeners.get(event) || []).slice();
    if (!list.length) return [];
    this._enter(event);
    const results = [];
    try {
      for (const rec of list) {
        const started = performance.now();
        try {
          const value = rec.listener(...args);
          if (value && typeof value.then === 'function') {
            const error = new TypeError(`Async hook used in synchronous hook '${event}'.`);
            this._handleError(error, { event, owner: rec.owner, listener: rec.listener });
            if (this.errorPolicy === 'throw') throw error;
          } else {
            results.push(value);
          }
        } catch (error) {
          this._handleError(error, { event, owner: rec.owner, listener: rec.listener });
          if (this.errorPolicy === 'throw') throw error;
        } finally {
          this.metrics?.observe?.('hook_duration_ms', performance.now() - started, { hook: event });
          if (rec.once) this.off(event, rec.id);
        }
      }
      return results;
    } finally {
      this._leave();
    }
  }

  async emit(name, ...args) {
    const event = String(name);
    const list = (this._listeners.get(event) || []).slice();
    if (!list.length) return [];
    this._enter(event);
    const results = [];
    try {
      for (const rec of list) {
        const started = performance.now();
        try {
          results.push(await rec.listener(...args));
        } catch (error) {
          this._handleError(error, { event, owner: rec.owner, listener: rec.listener });
          if (this.errorPolicy === 'throw') throw error;
        } finally {
          this.metrics?.observe?.('hook_duration_ms', performance.now() - started, { hook: event });
          if (rec.once) this.off(event, rec.id);
        }
      }
      return results;
    } finally {
      this._leave();
    }
  }

  snapshot() {
    return Object.fromEntries(Array.from(this._listeners, ([name, list]) => [name, list.map((rec) => ({
      id: rec.id,
      priority: rec.priority,
      once: rec.once,
      owner: rec.owner,
    }))]));
  }

  _enter(event) {
    this._depth++;
    if (this._depth > this.maxDepth) {
      this._depth--;
      throw new Error(`Hook recursion depth exceeded for '${event}'.`);
    }
  }

  _leave() {
    this._depth = Math.max(0, this._depth - 1);
  }

  _handleError(error, context) {
    this.metrics?.recordError?.(error, `hook:${context?.event || 'unknown'}`);
    if (this.onError) {
      try { this.onError(error, context); } catch {}
    }
    if (context?.event !== 'onError') {
      const listeners = (this._listeners.get('onError') || []).slice();
      for (const rec of listeners) {
        try { rec.listener(error, context); } catch {}
      }
    }
  }
}

/**
 * Adapter for older modules that expect a plain object with named hook slots.
 */
export function createLegacyHooksFacade(bus) {
  const facade = {
    hooks(definition, options) { return bus.register(definition, options); },
    register(definition, options) { return bus.register(definition, options); },
    on(name, listener, options) { return bus.on(name, listener, options); },
    once(name, listener, options) { return bus.once(name, listener, options); },
    off(name, listener) { return bus.off(name, listener); },
    emit(name, ...args) { return bus.emit(name, ...args); },
    emitSync(name, ...args) { return bus.emitSync(name, ...args); },
    snapshot() { return bus.snapshot(); },
  };

  Object.defineProperty(facade, '_hooks', {
    enumerable: false,
    value: new Proxy(Object.create(null), {
      get(_target, property) {
        if (typeof property !== 'string') return undefined;
        return (...args) => bus.emitSync(property, ...args);
      },
    }),
  });

  return Object.freeze(facade);
}

export default HookBus;
