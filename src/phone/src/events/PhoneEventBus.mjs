'use strict';

import { EventEmitter } from 'node:events';

export class PhoneEventBus {
  constructor(options = {}) {
    this.emitter = new EventEmitter({ captureRejections: true });
    this.emitter.setMaxListeners(Math.max(10, Number(options.maxListeners) || 100));
    this.external = options.external || null;
    this.onError = options.onError || null;
    this.emitter.on('error', (error) => this.onError?.(error));
  }
  on(name, listener) { this.emitter.on(name, listener); return () => this.emitter.off(name, listener); }
  once(name, listener) { this.emitter.once(name, listener); return () => this.emitter.off(name, listener); }
  off(name, listener) { this.emitter.off(name, listener); return this; }
  emit(name, payload) {
    try { this.emitter.emit(name, payload); } catch (error) { this.onError?.(error, name, payload); }
    try {
      if (typeof this.external?.dispatch === 'function') this.external.dispatch(name, payload);
      else if (typeof this.external?.emit === 'function') this.external.emit(name, payload);
    } catch (error) { this.onError?.(error, name, payload); }
    return payload;
  }
  async emitAsync(name, payload) {
    const listeners = this.emitter.listeners(name);
    for (const listener of listeners) {
      try { await listener(payload); } catch (error) { this.onError?.(error, name, payload); }
    }
    try {
      if (typeof this.external?.dispatchAsync === 'function') await this.external.dispatchAsync(name, payload);
      else if (typeof this.external?.dispatch === 'function') await this.external.dispatch(name, payload);
    } catch (error) { this.onError?.(error, name, payload); }
    return payload;
  }
}

export default PhoneEventBus;
