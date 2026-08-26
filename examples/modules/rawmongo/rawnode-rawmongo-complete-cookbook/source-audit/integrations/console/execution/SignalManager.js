'use strict';

import { ExitCode } from '../contracts/ExitCode.js';
import { CommandCancelledError } from '../errors/ConsoleError.js';

const SUPPORTED = new Set(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']);

/**
 * Owns console signal listeners without terminating the process. The launcher
 * remains responsible for final exit behavior; the kernel receives cancellation
 * through an AbortSignal and therefore stays embeddable and testable.
 */
export class SignalManager {
  constructor(options = {}) {
    this.enabled = options.enabled !== false;
    this.signals = [...new Set(options.signals || ['SIGINT', 'SIGTERM'])];
    this.command = options.command || 'console';
    this.controller = options.controller || new AbortController();
    this._externalController = !!options.controller;
    this.installed = false;
    this.handlers = new Map();
  }

  get signal() { return this.controller.signal; }

  /** Create an invocation-owned signal manager so embedded commands may run concurrently. */
  fork(command = this.command, options = {}) {
    return new SignalManager({
      enabled: options.enabled ?? this.enabled,
      signals: options.signals || this.signals,
      command: command || 'console',
      controller: options.controller,
    });
  }

  reset(command = this.command) {
    this.close();
    this.command = command || 'console';
    if (!this._externalController || this.controller.signal.aborted) {
      this.controller = new AbortController();
      this._externalController = false;
    }
    return this;
  }

  install() {
    if (!this.enabled || this.installed) return this;
    this.installed = true;
    for (const signal of this.signals) {
      if (!SUPPORTED.has(signal)) continue;
      const handler = () => {
        const code = signal === 'SIGINT' ? ExitCode.INTERRUPTED : ExitCode.TERMINATED;
        if (!this.controller.signal.aborted) {
          this.controller.abort(new CommandCancelledError(this.command, signal, code));
        }
      };
      try {
        process.on(signal, handler);
        this.handlers.set(signal, handler);
      } catch {}
    }
    return this;
  }

  abort(reason = null) {
    if (!this.controller.signal.aborted) {
      this.controller.abort(reason instanceof Error
        ? reason
        : new CommandCancelledError(this.command, reason || 'manual'));
    }
    return this;
  }

  close() {
    for (const [signal, handler] of this.handlers) process.removeListener(signal, handler);
    this.handlers.clear();
    this.installed = false;
    return this;
  }

  async [Symbol.asyncDispose]() { this.close(); }
}

export function linkAbortSignals(signals = []) {
  const controller = new AbortController();
  const removers = [];
  for (const signal of signals || []) {
    if (!signal) continue;
    if (signal.aborted) {
      if (!controller.signal.aborted) controller.abort(signal.reason);
      break;
    }
    const handler = () => {
      if (!controller.signal.aborted) controller.abort(signal.reason);
    };
    signal.addEventListener('abort', handler, { once: true });
    removers.push(() => signal.removeEventListener('abort', handler));
  }
  return Object.freeze({
    signal: controller.signal,
    abort: (reason) => { if (!controller.signal.aborted) controller.abort(reason); },
    dispose: () => { for (const remove of removers.splice(0)) remove(); },
  });
}

export default SignalManager;
