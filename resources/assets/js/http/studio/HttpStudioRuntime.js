'use strict';

const KEY = Symbol.for('RawNode.HttpStudio.Runtime');

export class HttpStudioRuntime {
  constructor(options = {}) {
    this.manifest = options.manifest || null;
    this.openapi = options.openapi || null;
    this.client = options.client || null;
    this.started = false;
    this.destroyed = false;
    this.history = [];
    this.maxHistory = Math.max(1, Number(options.maxHistory) || 128);
  }

  start() {
    if (this.destroyed) throw new Error('HTTP Studio browser runtime was destroyed.');
    this.started = true;
    globalThis.RawNode = globalThis.RawNode && typeof globalThis.RawNode === 'object' ? globalThis.RawNode : {};
    globalThis.RawNode.httpStudio = this;
    return this;
  }

  record(type, value = {}) {
    this.history.push(Object.freeze({ type: String(type), at: Date.now(), value }));
    if (this.history.length > this.maxHistory) this.history.splice(0, this.history.length - this.maxHistory);
    return this;
  }

  snapshot() {
    return Object.freeze({
      started: this.started,
      destroyed: this.destroyed,
      listenerOwned: false,
      transportOwned: false,
      manifest: this.manifest,
      openapi: this.openapi,
      client: this.client?.snapshot?.() || null,
      history: Object.freeze([...this.history]),
    });
  }

  destroy() {
    this.destroyed = true;
    this.started = false;
    if (globalThis.RawNode?.httpStudio === this) delete globalThis.RawNode.httpStudio;
  }
}

export function installHttpStudioRuntime(options = {}) {
  if (globalThis[KEY] && !globalThis[KEY].destroyed) return globalThis[KEY];
  const runtime = new HttpStudioRuntime(options).start();
  Object.defineProperty(globalThis, KEY, { configurable: true, value: runtime });
  return runtime;
}

export default HttpStudioRuntime;
