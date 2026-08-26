'use strict';

const DEFAULT_PHASES = Object.freeze([
  'onRegister',
  'onReady',
  'onRequest',
  'preRouting',
  'preHandler',
  'onSend',
  'onResponse',
  'onError',
  'onTimeout',
  'onDrain',
  'onClose',
]);

function normalizePriority(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function isPromiseLike(value) {
  return value != null && typeof value.then === 'function';
}

/**
 * Boot-compiled, priority-aware hook registry.
 *
 * Empty phases compile to null, so disabled hooks add no request-time arrays or
 * promise allocations. Hook functions may be synchronous or asynchronous.
 */
export class HookRegistry {
  constructor(options = {}) {
    this.errorPolicy = options.errorPolicy || 'propagate'; // propagate | isolate
    this._hooks = new Map(DEFAULT_PHASES.map((name) => [name, []]));
    this._compiled = new Map();
    this._order = 0;
    this._diagnostic = typeof options.onDiagnostic === 'function' ? options.onDiagnostic : null;
  }

  add(name, fn, options = {}) {
    const phase = String(name || '').trim();
    if (!phase) throw new TypeError('Hook phase is required');
    if (typeof fn !== 'function') throw new TypeError(`Hook [${phase}] must be a function`);
    if (!this._hooks.has(phase)) this._hooks.set(phase, []);

    const entry = {
      fn,
      name: options.name || fn.name || 'anonymous',
      priority: normalizePriority(options.priority),
      order: ++this._order,
      plugin: options.plugin || null,
    };
    const list = this._hooks.get(phase);
    list.push(entry);
    list.sort((a, b) => b.priority - a.priority || a.order - b.order);
    this._compiled.delete(phase);
    return () => this.remove(phase, fn);
  }

  remove(name, fn) {
    const phase = String(name || '');
    const list = this._hooks.get(phase);
    if (!list) return false;
    const index = list.findIndex((entry) => entry.fn === fn);
    if (index === -1) return false;
    list.splice(index, 1);
    this._compiled.delete(phase);
    return true;
  }

  has(name) {
    return (this._hooks.get(String(name))?.length || 0) > 0;
  }

  entries(name) {
    return (this._hooks.get(String(name)) || []).slice();
  }

  /** Compile a phase to a low-allocation sequential runner. */
  compile(name) {
    const phase = String(name || '');
    if (this._compiled.has(phase)) return this._compiled.get(phase);
    const entries = (this._hooks.get(phase) || []).slice();
    let runner = null;

    if (entries.length === 1) {
      const entry = entries[0];
      runner = (...args) => this._invoke(entry, args, phase);
    } else if (entries.length > 1) {
      runner = (...args) => this._runEntries(entries, args, phase);
    }

    this._compiled.set(phase, runner);
    return runner;
  }

  run(name, ...args) {
    const runner = this.compile(name);
    return runner ? runner(...args) : undefined;
  }

  /**
   * Run a phase until a hook returns a value other than undefined. Useful for
   * policy hooks where false means "handled/stop".
   */
  runUntil(name, ...args) {
    const entries = this._hooks.get(String(name)) || [];
    if (!entries.length) return undefined;
    return this._runUntil(entries, args, String(name));
  }

  /**
   * Waterfall runner used by onSend: each hook receives the normal arguments
   * followed by the current value and may return a replacement. Undefined keeps
   * the existing value. For HTTP this preserves (req, res, body).
   */
  runWaterfall(name, value, ...args) {
    const entries = this._hooks.get(String(name)) || [];
    if (!entries.length) return value;
    return this._runWaterfall(entries, value, args, String(name));
  }

  async _runEntries(entries, args, phase) {
    let last;
    for (const entry of entries) {
      const value = await this._invoke(entry, args, phase);
      if (value !== undefined) last = value;
    }
    return last;
  }

  async _runUntil(entries, args, phase) {
    for (const entry of entries) {
      const value = await this._invoke(entry, args, phase);
      if (value !== undefined) return value;
    }
    return undefined;
  }

  async _runWaterfall(entries, initial, args, phase) {
    let value = initial;
    for (const entry of entries) {
      const next = await this._invoke(entry, [...args, value], phase);
      if (next !== undefined) value = next;
    }
    return value;
  }

  _invoke(entry, args, phase) {
    try {
      const value = entry.fn(...args);
      if (!isPromiseLike(value)) return value;
      return value.catch((error) => this._handleError(error, entry, phase));
    } catch (error) {
      return this._handleError(error, entry, phase);
    }
  }

  _handleError(error, entry, phase) {
    this._diagnostic?.({
      type: 'hook-error',
      phase,
      hook: entry.name,
      plugin: entry.plugin,
      error,
    });
    if (this.errorPolicy === 'isolate') return undefined;
    throw error;
  }

  snapshot() {
    const output = Object.create(null);
    for (const [phase, entries] of this._hooks) {
      output[phase] = entries.map(({ name, priority, plugin }) => ({ name, priority, plugin }));
    }
    return output;
  }
}

export const HTTP_HOOK_PHASES = DEFAULT_PHASES;
