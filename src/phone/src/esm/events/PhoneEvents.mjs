
'use strict';

import { EventEmitter } from 'node:events';

export const PHONE_EVENTS = Object.freeze({
  QUEUED: 'phone:message:queued',
  OUTBOXED: 'phone:message:outboxed',
  SENDING: 'phone:message:sending',
  ATTEMPTED: 'phone:message:attempted',
  ACCEPTED: 'phone:message:accepted',
  FAILED: 'phone:message:failed',
  AMBIGUOUS: 'phone:message:ambiguous',
  FALLBACK: 'phone:provider:fallback',
  RECEIPT: 'phone:receipt:received',
  DELIVERED: 'phone:message:delivered',
  INBOUND: 'phone:message:inbound',
});

export class PhoneEvents {
  constructor(options = {}) {
    this.emitter = options.emitter || new EventEmitter();
    this.emitter.setMaxListeners(Number(options.maxListeners || 100));
    this.external = options.external || null;
    this.errorPolicy = options.errorPolicy || 'isolate';
    this.logger = options.logger || null;
  }
  on(name, listener) { this.emitter.on(name, listener); return () => this.off(name, listener); }
  once(name, listener) { this.emitter.once(name, listener); return () => this.off(name, listener); }
  off(name, listener) { this.emitter.off(name, listener); return this; }
  listeners(name) { return this.emitter.listeners(name); }

  async dispatch(name, payload) {
    const local = this.emitter.listeners(name).map((listener) => Promise.resolve().then(() => listener(payload, name)));
    if (this.external) {
      local.push(Promise.resolve().then(async () => {
        if (typeof this.external.dispatch === 'function') return this.external.dispatch(name, payload);
        if (typeof this.external.emit === 'function') return this.external.emit(name, payload);
        return undefined;
      }));
    }
    const results = await Promise.allSettled(local);
    const rejected = results.filter((result) => result.status === 'rejected');
    if (rejected.length) {
      this.logger?.error?.('Phone event listener failed', { event: name, failures: rejected.length });
      if (this.errorPolicy === 'propagate') throw rejected[0].reason;
    }
    return results;
  }
  emit(name, payload) { void this.dispatch(name, payload); return this; }
  close() { this.emitter.removeAllListeners(); }
}

export default PhoneEvents;
