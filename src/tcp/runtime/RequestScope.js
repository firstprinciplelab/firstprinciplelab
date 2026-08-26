'use strict';

export class RequestScope {
  constructor(container = null, values = {}) {
    this.parent = container;
    this.values = new Map(Object.entries(values));
    this.disposables = [];
    this.closed = false;
  }
  bind(key, value) { if (this.closed) throw new Error('TCP_SCOPE_CLOSED'); this.values.set(key, value); return this; }
  resolve(key) {
    if (this.values.has(key)) return this.values.get(key);
    try { return this.parent?.resolve?.(key) ?? this.parent?.get?.(key); } catch { return undefined; }
  }
  child(values = {}) { return new RequestScope(this, values); }
  disposeWith(value) { if (value) this.disposables.push(value); return value; }
  async close() {
    if (this.closed) return; this.closed = true;
    for (let i = this.disposables.length - 1; i >= 0; i--) {
      const value = this.disposables[i];
      try { if (typeof value?.[Symbol.asyncDispose] === 'function') await value[Symbol.asyncDispose](); else if (typeof value?.close === 'function') await value.close(); else if (typeof value?.dispose === 'function') await value.dispose(); } catch {}
    }
    this.disposables.length = 0; this.values.clear();
  }
}
export default RequestScope;
