'use strict';

export class ServiceProvider {
  constructor(app = null) {
    this.app = app;
    this.container = app?.container || app || null;
  }

  setApplication(app) {
    this.app = app;
    this.container = app?.container || app || null;
    return this;
  }

  bind(key, concrete, scope) { return this.app.bind(key, concrete, scope); }
  singleton(key, concrete) { return this.app.singleton(key, concrete); }
  transient(key, concrete) { return this.app.transient ? this.app.transient(key, concrete) : this.app.bind(key, concrete, 'transient'); }
  scoped(key, concrete, scope = 'request') {
    if (this.app.scoped) return this.app.scoped(key, concrete, scope);
    return scope === 'request' ? this.app.container.requestScope(key, concrete) : this.app.container.scoped(key, concrete, scope);
  }
  instance(key, value) { return this.app.instance(key, value); }
  alias(alias, original) { this.app.container.alias(alias, original); return this; }
  tag(key, ...tags) { this.app.container.tag(key, ...tags); return this; }
  resolve(key) { return this.app.resolve(key); }
  resolveAsync(key, options) { return this.app.resolveAsync ? this.app.resolveAsync(key, options) : this.app.container.resolveAsync(key, options); }
  tryResolve(key, fallback = null) { return this.app.tryResolve ? this.app.tryResolve(key, fallback) : fallback; }

  onShutdown(callback) {
    if (typeof callback !== 'function') return this;
    if (!this._shutdownCallbacks) this._shutdownCallbacks = [];
    this._shutdownCallbacks.push(callback);
    return this;
  }

  async teardown() {
    if (!this._shutdownCallbacks) return;
    for (let i = this._shutdownCallbacks.length - 1; i >= 0; i--) {
      await this._shutdownCallbacks[i]();
    }
  }
}

export default ServiceProvider;
