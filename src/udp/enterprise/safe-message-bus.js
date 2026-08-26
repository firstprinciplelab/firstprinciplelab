import { EventEmitter } from 'node:events';

/**
 * Separates application message names from EventEmitter lifecycle names. A route
 * called `error` is therefore an ordinary route and can never trigger Node's
 * special unhandled-error behavior.
 */
export class SafeMessageBus {
  #routes = new Map();
  #events = new EventEmitter({ captureRejections: true });

  constructor() {
    this.#events.on('error', (error) => {
      if (this.#events.listenerCount('unhandledLifecycleError') > 0) {
        this.#events.emit('unhandledLifecycleError', error);
      }
    });
  }

  get events() { return this.#events; }

  onMessage(name, handler) {
    validateName(name);
    if (typeof handler !== 'function') throw new TypeError('handler must be a function');
    let handlers = this.#routes.get(name);
    if (!handlers) {
      handlers = new Set();
      this.#routes.set(name, handlers);
    }
    handlers.add(handler);
    return this;
  }

  onceMessage(name, handler) {
    validateName(name);
    if (typeof handler !== 'function') throw new TypeError('handler must be a function');
    const wrapped = async (...args) => {
      this.offMessage(name, wrapped);
      return handler(...args);
    };
    return this.onMessage(name, wrapped);
  }

  offMessage(name, handler) {
    const handlers = this.#routes.get(name);
    if (!handlers) return this;
    handlers.delete(handler);
    if (handlers.size === 0) this.#routes.delete(name);
    return this;
  }

  hasMessage(name) { return (this.#routes.get(name)?.size ?? 0) > 0; }
  messageNames() { return [...this.#routes.keys()]; }

  onLifecycle(name, handler) {
    this.#events.on(name, handler);
    return this;
  }

  offLifecycle(name, handler) {
    this.#events.off(name, handler);
    return this;
  }

  emitLifecycle(name, ...args) {
    return this.#events.emit(name, ...args);
  }

  async dispatch(name, ...args) {
    validateName(name);
    const handlers = this.#routes.get(name);
    if (!handlers || handlers.size === 0) {
      this.#events.emit('unhandledMessage', name, ...args);
      return Object.freeze({ handled: false, count: 0 });
    }

    let count = 0;
    // Snapshot prevents registration changes from corrupting this dispatch.
    for (const handler of [...handlers]) {
      try {
        await handler(...args);
        count += 1;
      } catch (error) {
        this.#events.emit('handlerError', error, { name, handler });
      }
    }
    return Object.freeze({ handled: count > 0, count });
  }
}

function validateName(name) {
  if (typeof name !== 'string' || name.length === 0) {
    throw new TypeError('message name must be a non-empty string');
  }
}
