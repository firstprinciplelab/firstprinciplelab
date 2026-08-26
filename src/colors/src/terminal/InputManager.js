'use strict';

export class InputManager {
  constructor(stream = process.stdin, options = {}) {
    this.stream = stream;
    this.options = options;
    this.listeners = new Set();
    this._leases = new Set();
    this.rawRefs = 0;
    this.closed = false;
    this.onData = (chunk) => this._dispatch(chunk);
  }

  acquire(handler, options = {}) {
    if (this.closed) throw new Error('Input manager is closed.');
    if (typeof handler !== 'function') throw new TypeError('Input handler must be a function.');

    const lease = {
      handler,
      raw: options.raw !== false,
      active: true,
    };

    const wasEmpty = this._leases.size === 0;
    this._leases.add(lease);
    this.listeners.add(handler);

    if (wasEmpty) {
      this.stream?.on?.('data', this.onData);
      this.stream?.resume?.();
    }

    if (lease.raw && this.stream?.isTTY && typeof this.stream.setRawMode === 'function') {
      this.rawRefs += 1;
      if (this.rawRefs === 1) this.stream.setRawMode(true);
    }

    return () => this._releaseLease(lease);
  }

  release(handler, options = {}) {
    for (const lease of this._leases) {
      if (lease.handler !== handler) continue;
      if (options.raw !== undefined && lease.raw !== (options.raw !== false)) continue;
      return this._releaseLease(lease);
    }
    return false;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const lease of this._leases) lease.active = false;
    this._leases.clear();
    this.listeners.clear();
    this.stream?.removeListener?.('data', this.onData);
    if (this.rawRefs > 0 && this.stream?.isTTY && typeof this.stream.setRawMode === 'function') {
      try { this.stream.setRawMode(false); } catch {}
    }
    this.rawRefs = 0;
  }

  snapshot() {
    return {
      closed: this.closed,
      leases: this._leases.size,
      listeners: this.listeners.size,
      rawRefs: this.rawRefs,
      rawMode: this.rawRefs > 0,
    };
  }

  _releaseLease(lease) {
    if (!lease?.active) return false;
    lease.active = false;
    this._leases.delete(lease);

    if (lease.raw && this.rawRefs > 0) {
      this.rawRefs -= 1;
      if (this.rawRefs === 0 && this.stream?.isTTY && typeof this.stream.setRawMode === 'function') {
        try { this.stream.setRawMode(false); } catch {}
      }
    }

    let handlerStillActive = false;
    for (const active of this._leases) {
      if (active.handler === lease.handler) { handlerStillActive = true; break; }
    }
    if (!handlerStillActive) this.listeners.delete(lease.handler);
    if (this._leases.size === 0) this.stream?.removeListener?.('data', this.onData);
    return true;
  }

  _dispatch(chunk) {
    for (const lease of Array.from(this._leases)) {
      if (!lease.active) continue;
      try {
        const result = lease.handler(chunk);
        if (result && typeof result.then === 'function') {
          Promise.resolve(result).catch((error) => this._reportError(error));
        }
      } catch (error) {
        this._reportError(error);
      }
    }
  }

  _reportError(error) {
    try { this.options.onError?.(error); } catch {}
  }
}

export default InputManager;
