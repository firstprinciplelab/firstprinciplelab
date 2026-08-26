"use strict";

const { EventEmitter } = require('node:events');

class PhoneEventBus extends EventEmitter {
  constructor(options = {}) {
    super({ captureRejections: true });
    this.setMaxListeners(Number(options.maxListeners || 100));
    this.external = options.external || null;
    this.errorPolicy = options.errorPolicy || 'isolate';
    this.logger = options.logger || null;
    this.on('error', (error) => this.logger?.error?.('Phone event listener failed.', { error }));
  }

  async dispatch(name, payload = {}) {
    const listeners = this.listeners(name);
    const wildcard = this.listeners('*');
    const failures = [];
    for (const listener of [...listeners, ...wildcard.map((fn) => (value) => fn(name, value))]) {
      try { await listener(payload); }
      catch (error) {
        failures.push(error);
        if (this.errorPolicy === 'propagate') throw error;
        this.logger?.error?.(`Phone event listener failed for ${name}.`, { error });
      }
    }
    if (this.external) {
      try {
        if (typeof this.external.dispatch === 'function') await this.external.dispatch(name, payload);
        else if (typeof this.external.emit === 'function') this.external.emit(name, payload);
      } catch (error) {
        failures.push(error);
        if (this.errorPolicy === 'propagate') throw error;
      }
    }
    return { event: name, listeners: listeners.length + wildcard.length, failures };
  }

  emitIsolated(name, payload = {}) {
    queueMicrotask(() => this.dispatch(name, payload).catch((error) => this.emit('error', error)));
  }
}

module.exports = { PhoneEventBus };
