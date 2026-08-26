'use strict';

export class EventBridge {
  constructor(options = {}) {
    this.events = options.events || null;
    this.skin = options.skin || null;
    this.server = options.server || null;
    this.prefix = options.prefix || 'tcp';
    this.disposers = [];
    this.onError = typeof options.onError === 'function' ? options.onError : null;
  }

  _dispatch(name, args) {
    if (!this.events) return;
    const eventName = `${this.prefix}:${name}`;
    try {
      const result = typeof this.events.dispatch === 'function'
        ? this.events.dispatch(eventName, ...args)
        : this.events.emit?.(eventName, ...args);
      if (result && typeof result.then === 'function') result.catch((error) => this.onError?.(error, eventName, args));
    } catch (error) { this.onError?.(error, eventName, args); }
  }

  _attach(target, name, alias = name) {
    if (!target?.on) return;
    const listener = (...args) => this._dispatch(alias, args);
    target.on(name, listener);
    this.disposers.push(() => target.off?.(name, listener));
  }

  attach() {
    for (const name of ['connection', 'disconnect', 'handlerError', 'handlerTimeout', 'protocolError', 'backpressure', 'drain', 'capacityError', 'draining']) this._attach(this.skin, name);
    for (const name of ['listening', 'draining', 'connection', 'disconnect', 'connectionRejected', 'socketError', 'socketTimeout', 'tlsClientError', 'close']) this._attach(this.server, name, `server:${name}`);
    return this;
  }

  close() { for (const dispose of this.disposers.splice(0)) dispose(); }
}
export default EventBridge;
