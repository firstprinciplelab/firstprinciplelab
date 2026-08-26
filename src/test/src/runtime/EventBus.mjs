'use strict';

export class EventBus {
  constructor({ errorPolicy = 'isolate', onError = null } = {}) {
    this.errorPolicy = errorPolicy;
    this.onError = onError;
    this.listeners = new Map();
    this.anyListeners = new Set();
    this.closed = false;
  }

  on(type, listener, options = {}) {
    if (typeof listener !== 'function') throw new TypeError('Event listener must be a function.');
    const record = { listener, priority: Number(options.priority) || 0, once: options.once === true };
    if (type === '*' || type == null) this.anyListeners.add(record);
    else {
      const list = this.listeners.get(type) || [];
      list.push(record);
      list.sort((a, b) => b.priority - a.priority);
      this.listeners.set(type, list);
    }
    let active = true;
    return () => {
      if (!active) return false;
      active = false;
      const collection = type === '*' || type == null ? this.anyListeners : this.listeners.get(type);
      if (!collection) return false;
      if (collection instanceof Set) return collection.delete(record);
      const index = collection.indexOf(record);
      if (index === -1) return false;
      collection.splice(index, 1);
      if (!collection.length) this.listeners.delete(type);
      return true;
    };
  }

  once(type, listener, options = {}) { return this.on(type, listener, { ...options, once: true }); }

  async emit(event) {
    if (this.closed) return [];
    const records = [
      ...(this.listeners.get(event.type) || []),
      ...this.anyListeners,
    ].sort((a, b) => b.priority - a.priority);
    const results = [];
    for (const record of records) {
      try {
        results.push(await record.listener(event));
      } catch (error) {
        if (typeof this.onError === 'function') {
          try { await this.onError(error, event, record.listener); } catch {}
        }
        if (this.errorPolicy === 'throw') throw error;
        results.push({ error });
      } finally {
        if (record.once) this._removeRecord(event.type, record);
      }
    }
    return results;
  }

  _removeRecord(type, record) {
    this.anyListeners.delete(record);
    const list = this.listeners.get(type);
    if (!list) return;
    const index = list.indexOf(record);
    if (index >= 0) list.splice(index, 1);
    if (!list.length) this.listeners.delete(type);
  }

  clear() {
    this.listeners.clear();
    this.anyListeners.clear();
  }

  close() {
    this.closed = true;
    this.clear();
  }
}
