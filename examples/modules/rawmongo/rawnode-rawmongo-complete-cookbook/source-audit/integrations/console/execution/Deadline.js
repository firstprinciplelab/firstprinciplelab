'use strict';

import { CommandTimeoutError } from '../errors/ConsoleError.js';

export class Deadline {
  constructor(command, timeoutMs = 0, options = {}) {
    this.command = command;
    this.timeoutMs = Math.max(0, Number(timeoutMs) || 0);
    this.startedAt = Date.now();
    this.expiresAt = this.timeoutMs > 0 ? this.startedAt + this.timeoutMs : 0;
    this.controller = new AbortController();
    this._timer = null;
    this._links = [];
    this._closed = false;
    if (options.signal) this.link(options.signal);
    if (this.timeoutMs > 0) {
      this._timer = setTimeout(() => {
        if (!this.controller.signal.aborted) {
          this.controller.abort(new CommandTimeoutError(command, this.timeoutMs));
        }
      }, this.timeoutMs);
      if (options.unref === true) this._timer.unref?.();
    }
  }

  get signal() { return this.controller.signal; }
  get remainingMs() { return this.expiresAt ? Math.max(0, this.expiresAt - Date.now()) : Number.POSITIVE_INFINITY; }
  get expired() { return this.expiresAt > 0 && Date.now() >= this.expiresAt; }

  link(signal) {
    if (!signal || signal === this.signal) return this;
    if (signal.aborted) {
      if (!this.signal.aborted) this.controller.abort(signal.reason);
      return this;
    }
    const handler = () => {
      if (!this.signal.aborted) this.controller.abort(signal.reason);
    };
    signal.addEventListener('abort', handler, { once: true });
    this._links.push(() => signal.removeEventListener('abort', handler));
    return this;
  }

  throwIfAborted() {
    if (!this.signal.aborted) return;
    if (this.signal.reason instanceof Error) throw this.signal.reason;
    throw new DOMException('Operation aborted.', 'AbortError');
  }

  async race(value) {
    this.throwIfAborted();
    const task = Promise.resolve(value);
    let handler = null;
    const aborted = new Promise((_, reject) => {
      handler = () => reject(this.signal.reason instanceof Error
        ? this.signal.reason
        : new DOMException('Operation aborted.', 'AbortError'));
      this.signal.addEventListener('abort', handler, { once: true });
    });
    try { return await Promise.race([task, aborted]); }
    finally { if (handler) this.signal.removeEventListener('abort', handler); }
  }

  abort(reason = null) {
    if (!this.signal.aborted) this.controller.abort(reason || new CommandTimeoutError(this.command, this.timeoutMs));
    return this;
  }

  close() {
    if (this._closed) return;
    this._closed = true;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    for (const unlink of this._links.splice(0)) unlink();
  }

  dispose() { this.close(); }
  async [Symbol.asyncDispose]() { this.close(); }
}

export default Deadline;
