'use strict';

function normalizeName(name) {
  const key = String(name ?? '').trim();
  if (!key) throw new TypeError('Data source name is required.');
  return key;
}

function assertSource(source) {
  if (!source || (typeof source !== 'object' && typeof source !== 'function')) {
    throw new TypeError('Data source must be an object or function.');
  }
  return source;
}

async function disposeSource(source) {
  if (!source) return;
  if (typeof source[Symbol.asyncDispose] === 'function') return source[Symbol.asyncDispose]();
  if (typeof source.dispose === 'function') return source.dispose();
  if (typeof source.close === 'function') return source.close();
  if (typeof source[Symbol.dispose] === 'function') return source[Symbol.dispose]();
}

export class DataSourceRegistry {
  constructor() {
    this._sources = new Map();
    this._closed = false;
  }

  set(name, source) {
    if (this._closed) throw new Error('DataSourceRegistry is closed.');
    this._sources.set(normalizeName(name), assertSource(source));
    return this;
  }

  register(name, source) {
    this.set(name, source);
    return () => this.delete(name);
  }

  get(name) {
    return this._sources.get(String(name)) || null;
  }

  getOrFail(name) {
    const source = this.get(name);
    if (!source) {
      const error = new Error(`Unknown data source '${String(name)}'.`);
      error.code = 'COLORS_DATA_SOURCE_NOT_FOUND';
      throw error;
    }
    return source;
  }

  has(name) {
    return this._sources.has(String(name));
  }

  delete(name) {
    return this._sources.delete(String(name));
  }

  async remove(name, options = {}) {
    const key = String(name);
    const source = this._sources.get(key);
    if (!source) return false;
    if (options.expected !== undefined && source !== options.expected) return false;
    this._sources.delete(key);
    if (options.close !== false) await disposeSource(source);
    return true;
  }

  list() {
    return Array.from(this._sources.keys());
  }

  entries() {
    return Array.from(this._sources.entries());
  }

  async read(name, context = {}) {
    const source = this.getOrFail(name);
    if (typeof source.read === 'function') return source.read(context);
    if (typeof source === 'function') return source(context);
    throw new TypeError(`Data source '${String(name)}' does not implement read().`);
  }

  stream(name, options = {}) {
    const source = this.getOrFail(name);
    if (typeof source.stream !== 'function') {
      throw new TypeError(`Data source '${String(name)}' does not implement stream().`);
    }
    return source.stream(options);
  }

  snapshot() {
    return {
      closed: this._closed,
      size: this._sources.size,
      sources: Array.from(this._sources, ([name, source]) => ({
        name,
        type: source?.constructor?.name || typeof source,
        readable: typeof source?.read === 'function' || typeof source === 'function',
        streamable: typeof source?.stream === 'function',
        disposable: typeof source?.close === 'function'
          || typeof source?.dispose === 'function'
          || typeof source?.[Symbol.dispose] === 'function'
          || typeof source?.[Symbol.asyncDispose] === 'function',
      })),
    };
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    const sources = Array.from(new Set(this._sources.values()));
    this._sources.clear();
    const errors = [];
    for (const source of sources.reverse()) {
      try { await disposeSource(source); }
      catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'One or more data sources failed to close.');
  }

  async dispose() {
    await this.close();
  }

  async [Symbol.asyncDispose]() {
    await this.close();
  }
}

export default DataSourceRegistry;
