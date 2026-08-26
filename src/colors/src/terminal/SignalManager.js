'use strict';

const DEFAULT_SIGNALS = Object.freeze(['SIGINT', 'SIGTERM', 'SIGHUP']);
const registrations = new Map();
const installedHandlers = new Map();

function reportUnhandled(error) {
  queueMicrotask(() => {
    try { process.emitWarning?.(error, { code: 'RAWNODE_COLORS_SIGNAL_CALLBACK' }); }
    catch {}
  });
}

function dispatch(signal) {
  const callbacks = registrations.get(signal);
  if (!callbacks?.size) return;

  for (const callback of Array.from(callbacks)) {
    try {
      const result = callback(signal);
      if (result && typeof result.then === 'function') {
        Promise.resolve(result).catch(reportUnhandled);
      }
    } catch (error) {
      reportUnhandled(error);
    }
  }
}

function install(signal) {
  if (installedHandlers.has(signal)) return;
  const handler = () => dispatch(signal);
  try {
    process.on(signal, handler);
    installedHandlers.set(signal, handler);
  } catch {
    // Unsupported operating-system signals and restricted runtimes are treated
    // as unavailable rather than making terminal construction fail.
  }
}

function uninstall(signal) {
  if ((registrations.get(signal)?.size || 0) > 0) return;
  const handler = installedHandlers.get(signal);
  if (!handler) return;
  try { process.off(signal, handler); } catch {}
  installedHandlers.delete(signal);
}

export class SignalManager {
  constructor(options = {}) {
    this.signals = Array.isArray(options.signals) && options.signals.length
      ? Array.from(new Set(options.signals.map(String).filter(Boolean)))
      : [...DEFAULT_SIGNALS];
    this.onError = typeof options.onError === 'function' ? options.onError : null;
    this._disposers = new Set();
  }

  register(callback) {
    if (typeof callback !== 'function') throw new TypeError('Signal callback must be a function.');

    let active = true;
    const wrapped = (signal) => {
      try {
        const result = callback(signal);
        if (result && typeof result.then === 'function') {
          return Promise.resolve(result).catch((error) => {
            if (this.onError) return this.onError(error, signal);
            reportUnhandled(error);
          });
        }
        return result;
      } catch (error) {
        if (this.onError) return this.onError(error, signal);
        reportUnhandled(error);
      }
    };

    const cleanup = [];
    for (const signal of this.signals) {
      let set = registrations.get(signal);
      if (!set) {
        set = new Set();
        registrations.set(signal, set);
      }
      set.add(wrapped);
      install(signal);
      cleanup.push(() => {
        set.delete(wrapped);
        if (!set.size) registrations.delete(signal);
        uninstall(signal);
      });
    }

    const off = () => {
      if (!active) return;
      active = false;
      this._disposers.delete(off);
      for (const dispose of cleanup.splice(0)) dispose();
    };

    this._disposers.add(off);
    return off;
  }

  start(callback) {
    return callback ? this.register(callback) : this;
  }

  close() {
    this.dispose();
  }

  dispose() {
    for (const dispose of Array.from(this._disposers)) dispose();
    this._disposers.clear();
  }

  static dispatch(signal) {
    dispatch(String(signal));
  }

  static snapshot(signals = DEFAULT_SIGNALS) {
    const list = Array.isArray(signals) ? signals : DEFAULT_SIGNALS;
    return Object.fromEntries(list.map((signal) => [signal, registrations.get(signal)?.size || 0]));
  }

  static installed(signals = DEFAULT_SIGNALS) {
    const list = Array.isArray(signals) ? signals : DEFAULT_SIGNALS;
    return Object.fromEntries(list.map((signal) => [signal, installedHandlers.has(signal)]));
  }
}

export default SignalManager;
