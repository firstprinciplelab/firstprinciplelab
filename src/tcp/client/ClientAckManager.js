'use strict';

import { TcpCapacityError, TcpTimeoutError, TcpDeliveryError } from '../errors/TcpError.js';

export class ClientAckManager {
  constructor(options = {}) {
    this.timeoutMs = Math.max(0, Number(options.timeoutMs) || 10_000);
    this.maxPending = Math.max(1, Number(options.maxPending) || 10_000);
    this.unrefTimers = options.unrefTimers === true;
    this._sequence = 0;
    this._pending = new Map();
    this.metrics = { created: 0, resolved: 0, timedOut: 0, rejected: 0, unknown: 0 };
  }

  get size() { return this._pending.size; }

  create(callback = null, options = {}) {
    if (this._pending.size >= this.maxPending) {
      throw new TcpCapacityError('Maximum pending client acknowledgements exceeded', {
        code: 'TCP_CLIENT_ACK_CAPACITY',
        meta: { pending: this._pending.size, maxPending: this.maxPending },
      });
    }
    const id = (++this._sequence >>> 0).toString(36);
    const timeoutMs = Math.max(0, Number(options.timeoutMs ?? this.timeoutMs));
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    const entry = { id, callback, resolve, reject, timer: null, createdAt: Date.now() };
    if (timeoutMs > 0) {
      entry.timer = setTimeout(() => {
        if (!this._pending.delete(id)) return;
        this.metrics.timedOut++;
        const error = new TcpTimeoutError('TCP acknowledgement timed out', {
          code: 'TCP_ACK_TIMEOUT',
          meta: { ackId: id, timeoutMs },
        });
        try { callback?.({ error: 'ACK_TIMEOUT', code: error.code }); } catch {}
        reject(error);
      }, timeoutMs);
      if (this.unrefTimers) entry.timer.unref?.();
    }
    this._pending.set(id, entry);
    this.metrics.created++;
    return { id, promise };
  }

  resolve(id, value) {
    const key = String(id);
    const entry = this._pending.get(key);
    if (!entry) { this.metrics.unknown++; return false; }
    this._pending.delete(key);
    if (entry.timer) clearTimeout(entry.timer);
    this.metrics.resolved++;
    try { entry.callback?.(value); } catch {}
    entry.resolve(value);
    return true;
  }

  reject(id, error, options = {}) {
    const key = String(id);
    const entry = this._pending.get(key);
    if (!entry) { this.metrics.unknown++; return false; }
    this._pending.delete(key);
    if (entry.timer) clearTimeout(entry.timer);
    this.metrics.rejected++;
    const reason = error instanceof Error ? error : new TcpDeliveryError(String(error || 'TCP acknowledgement cancelled'), {
      code: options.code || 'TCP_ACK_CANCELLED',
      delivery: options.delivery || 'not_admitted',
    });
    if (options.notifyCallback !== false) {
      try { entry.callback?.({ error: reason.code || 'ACK_CANCELLED' }); } catch {}
    }
    entry.reject(reason);
    return true;
  }

  drop(id) {
    const key = String(id);
    const entry = this._pending.get(key);
    if (!entry) return false;
    this._pending.delete(key);
    if (entry.timer) clearTimeout(entry.timer);
    return true;
  }

  rejectAll(error = null) {
    const reason = error instanceof Error ? error : new TcpDeliveryError('TCP client disconnected before acknowledgement', {
      code: 'TCP_ACK_DISCONNECTED',
      delivery: 'ambiguous',
    });
    for (const entry of this._pending.values()) {
      if (entry.timer) clearTimeout(entry.timer);
      this.metrics.rejected++;
      try { entry.callback?.({ error: reason.code || 'ACK_DISCONNECTED' }); } catch {}
      entry.reject(reason);
    }
    this._pending.clear();
  }

  close(error = null) { this.rejectAll(error); }
  snapshot() { return { pending: this.size, maxPending: this.maxPending, ...this.metrics }; }
}

export default ClientAckManager;
