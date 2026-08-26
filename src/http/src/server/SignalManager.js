'use strict';

const DEFAULT_SIGNALS = Object.freeze(['SIGTERM', 'SIGINT']);

function normalizeSignals(value) {
  const list = value == null ? DEFAULT_SIGNALS : (Array.isArray(value) ? value : [value]);
  return Array.from(new Set(list.map((signal) => String(signal).trim()).filter(Boolean)));
}

/**
 * Opt-in process signal integration for graceful RawNode shutdown.
 *
 * The HTTP package never installs global signal listeners by itself. Applications
 * may create one manager per process and explicitly install/uninstall it.
 */
export class SignalManager {
  constructor(app, options = {}) {
    if (!app || typeof app.close !== 'function') {
      throw new TypeError('SignalManager requires a RawNode application with close().');
    }
    this.app = app;
    this.target = options.target || process;
    this.signals = normalizeSignals(options.signals);
    this.timeoutMs = Math.max(0, Number(options.timeoutMs ?? options.gracefulTimeoutMs ?? 30_000));
    this.exitCode = Number.isInteger(options.exitCode) ? options.exitCode : 0;
    this.errorExitCode = Number.isInteger(options.errorExitCode) ? options.errorExitCode : 1;
    this.setExitCode = options.setExitCode === true;
    this.forceExit = options.forceExit === true;
    this.unrefTimer = options.unrefTimer !== false;
    this.closeOptions = { ...(options.close || {}) };
    this.onSignal = typeof options.onSignal === 'function' ? options.onSignal : null;
    this.onClosed = typeof options.onClosed === 'function' ? options.onClosed : null;
    this.onError = typeof options.onError === 'function' ? options.onError : null;
    this.installed = false;
    this.closing = false;
    this.closed = false;
    this.lastSignal = null;
    this.lastError = null;
    this._handlers = new Map();
    this._closePromise = null;
    this._forceTimer = null;
  }

  install() {
    if (this.installed) return this;
    if (!this.target || typeof this.target.on !== 'function') {
      throw new TypeError('SignalManager target must implement on() and removeListener().');
    }
    for (const signal of this.signals) {
      const handler = () => { void this.handle(signal); };
      this._handlers.set(signal, handler);
      this.target.on(signal, handler);
    }
    this.installed = true;
    return this;
  }

  uninstall() {
    if (!this.installed) return this;
    const remove = this.target?.off || this.target?.removeListener;
    if (typeof remove === 'function') {
      for (const [signal, handler] of this._handlers) remove.call(this.target, signal, handler);
    }
    this._handlers.clear();
    this.installed = false;
    return this;
  }

  handle(signal = 'manual') {
    if (this._closePromise) return this._closePromise;
    this.closing = true;
    this.lastSignal = String(signal);

    this._closePromise = (async () => {
      await this.onSignal?.(this.lastSignal, this.app, this);
      this._armForceTimer();
      const result = await this.app.close({ timeoutMs: this.timeoutMs, ...this.closeOptions });
      this.closed = true;
      this.closing = false;
      this._clearForceTimer();
      this.uninstall();
      if (this.setExitCode && this.target === process) process.exitCode = this.exitCode;
      await this.onClosed?.(result, this.lastSignal, this);
      return result;
    })().catch(async (error) => {
      this.lastError = error;
      this.closing = false;
      this._clearForceTimer();
      if (this.setExitCode && this.target === process) process.exitCode = this.errorExitCode;
      try { await this.onError?.(error, this.lastSignal, this); } catch {}
      throw error;
    });

    return this._closePromise;
  }

  snapshot() {
    return {
      installed: this.installed,
      closing: this.closing,
      closed: this.closed,
      signals: this.signals.slice(),
      timeoutMs: this.timeoutMs,
      lastSignal: this.lastSignal,
      lastError: this.lastError ? {
        name: this.lastError.name,
        code: this.lastError.code,
        message: this.lastError.message,
      } : null,
    };
  }

  _armForceTimer() {
    if (!this.forceExit || this.timeoutMs <= 0 || this.target !== process || this._forceTimer) return;
    this._forceTimer = setTimeout(() => process.exit(this.errorExitCode), this.timeoutMs);
    if (this.unrefTimer) this._forceTimer.unref?.();
  }

  _clearForceTimer() {
    if (this._forceTimer) clearTimeout(this._forceTimer);
    this._forceTimer = null;
  }
}

export function manageSignals(app, options = {}) {
  return new SignalManager(app, options).install();
}

export default SignalManager;
