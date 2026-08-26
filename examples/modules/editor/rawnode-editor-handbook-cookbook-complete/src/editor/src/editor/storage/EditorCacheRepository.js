'use strict';

const MISS = Object.freeze({ __editorCacheMiss: 1 });

function encode(value) {
  return encodeURIComponent(String(value ?? '_'));
}

export class EditorCacheRepository {
  constructor(cache = null, options = {}) {
    this.cache = cache;
    this.enabled = options.enabled !== false && !!cache;
    this.prefix = options.prefix || 'editor:doc:';
    this.ttl = options.ttl ?? 0;
    this.negativeTtl = Math.max(0, Number(options.negativeTtl) || 5_000);
    this.failOpen = options.failOpen !== false;
    this.logger = options.logger || console;
    this.inflight = new Map();
  }

  key(documentId, context = {}) {
    return `${this.prefix}${encode(context.tenantId)}:${encode(context.workspaceId)}:${encode(documentId)}`;
  }

  async _call(methods, ...args) {
    if (!this.enabled) return undefined;
    for (const method of methods) {
      if (typeof this.cache?.[method] === 'function') {
        try { return await this.cache[method](...args); }
        catch (error) {
          if (!this.failOpen) throw error;
          this.logger?.warn?.('[editor.cache] operation failed', { method, error: error?.message });
          return undefined;
        }
      }
    }
    return undefined;
  }

  async get(documentId, context = {}) {
    const value = await this._call(['get'], this.key(documentId, context));
    if (value?.__editorCacheMiss === 1) return { hit: true, document: null, negative: true };
    return value == null ? { hit: false, document: null, negative: false } : { hit: true, document: value, negative: false };
  }

  async set(document, context = {}) {
    if (!document) return this.setMissing(context.documentId, context);
    const key = this.key(document.id, context);
    const result = await this._call(['set', 'put'], key, document, this.ttl);
    return result ?? true;
  }

  async setMissing(documentId, context = {}) {
    if (!this.negativeTtl) return false;
    const result = await this._call(['set', 'put'], this.key(documentId, context), MISS, this.negativeTtl);
    return result ?? true;
  }

  async forget(documentId, context = {}) {
    const result = await this._call(['forget', 'delete', 'del', 'remove'], this.key(documentId, context));
    return result ?? false;
  }

  async remember(documentId, context, loader) {
    const cached = await this.get(documentId, context);
    if (cached.hit) return cached.document;
    const key = this.key(documentId, context);
    if (this.inflight.has(key)) return this.inflight.get(key);
    const promise = Promise.resolve().then(loader).then(async (document) => {
      if (document) await this.set(document, context);
      else await this.setMissing(documentId, context);
      return document;
    }).finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
}
