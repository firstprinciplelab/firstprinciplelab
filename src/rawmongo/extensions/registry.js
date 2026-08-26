'use strict';

import { RawMongoConfigurationError } from '../errors.js';

const DEFAULT_LIMITS = Object.freeze({
  commandMiddleware: 64,
  queryMacros: 256,
  validators: 128,
  casts: 256,
  resultCodecs: 128,
  cacheStrategies: 64,
  topologyObservers: 64,
});

function normalizedName(value) {
  const name = String(value || '').trim();
  if (!name) throw new RawMongoConfigurationError('Extension names must be non-empty strings.');
  if (name.includes('\0')) throw new RawMongoConfigurationError('Extension names cannot contain null bytes.');
  return name;
}

/**
 * Bounded, deterministic, freezeable registry used by every RawMongo extension
 * point. Registration is explicit; production boot can freeze the registry so
 * request handlers cannot mutate process-wide behavior accidentally.
 */
export class ExtensionRegistry {
  constructor(name = 'extensions', options = {}) {
    this.name = normalizedName(name);
    this.maxEntries = Math.max(1, Number(options.maxEntries) || 256);
    this.duplicate = options.duplicate || 'reject';
    this._entries = new Map();
    this._frozen = false;
  }

  get size() { return this._entries.size; }
  get frozen() { return this._frozen; }

  register(name, value, options = {}) {
    if (this._frozen) {
      throw new RawMongoConfigurationError(`RawMongo extension registry '${this.name}' is frozen.`);
    }
    const key = normalizedName(name);
    const replace = options.replace === true || this.duplicate === 'replace';
    if (this._entries.has(key) && !replace) {
      throw new RawMongoConfigurationError(`RawMongo extension '${this.name}:${key}' is already registered.`);
    }
    if (!this._entries.has(key) && this._entries.size >= this.maxEntries) {
      throw new RawMongoConfigurationError(
        `RawMongo extension registry '${this.name}' reached its ${this.maxEntries}-entry limit.`,
      );
    }
    this._entries.set(key, value);
    return this;
  }

  registerMany(values = {}, options = {}) {
    if (values instanceof Map) {
      for (const [name, value] of values) this.register(name, value, options);
      return this;
    }
    if (Array.isArray(values)) {
      values.forEach((value, index) => {
        const name = value?.extensionName || value?.name || `${this.name}:${index}`;
        this.register(name, value, options);
      });
      return this;
    }
    if (values && typeof values === 'object') {
      for (const [name, value] of Object.entries(values)) this.register(name, value, options);
    }
    return this;
  }

  unregister(name) {
    if (this._frozen) {
      throw new RawMongoConfigurationError(`RawMongo extension registry '${this.name}' is frozen.`);
    }
    return this._entries.delete(normalizedName(name));
  }

  clear() {
    if (this._frozen) {
      throw new RawMongoConfigurationError(`RawMongo extension registry '${this.name}' is frozen.`);
    }
    this._entries.clear();
    return this;
  }

  has(name) { return this._entries.has(normalizedName(name)); }
  get(name) { return this._entries.get(normalizedName(name)); }

  require(name) {
    const key = normalizedName(name);
    if (!this._entries.has(key)) {
      throw new RawMongoConfigurationError(`RawMongo extension '${this.name}:${key}' is not registered.`);
    }
    return this._entries.get(key);
  }

  names() { return Object.freeze(Array.from(this._entries.keys())); }
  values() { return Object.freeze(Array.from(this._entries.values())); }
  entries() { return Object.freeze(Array.from(this._entries.entries())); }

  freeze() { this._frozen = true; return this; }

  clone(options = {}) {
    const copy = new ExtensionRegistry(this.name, {
      maxEntries: options.maxEntries || this.maxEntries,
      duplicate: options.duplicate || this.duplicate,
    });
    copy.registerMany(this._entries);
    if (options.frozen === true || (options.frozen !== false && this._frozen)) copy.freeze();
    return copy;
  }

  snapshot() {
    return Object.freeze({
      name: this.name,
      size: this.size,
      maxEntries: this.maxEntries,
      frozen: this._frozen,
      names: this.names(),
    });
  }

  [Symbol.iterator]() { return this._entries[Symbol.iterator](); }
}

/** Client-owned collection of all first-party extension points. */
export class RawMongoExtensions {
  constructor(options = {}) {
    const limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
    this.commandMiddleware = new ExtensionRegistry('commandMiddleware', { maxEntries: limits.commandMiddleware });
    this.queryMacros = new ExtensionRegistry('queryMacros', { maxEntries: limits.queryMacros });
    this.validators = new ExtensionRegistry('validators', { maxEntries: limits.validators });
    this.casts = new ExtensionRegistry('casts', { maxEntries: limits.casts });
    this.resultCodecs = new ExtensionRegistry('resultCodecs', { maxEntries: limits.resultCodecs });
    this.cacheStrategies = new ExtensionRegistry('cacheStrategies', { maxEntries: limits.cacheStrategies });
    this.topologyObservers = new ExtensionRegistry('topologyObservers', { maxEntries: limits.topologyObservers });

    for (const name of Object.keys(DEFAULT_LIMITS)) {
      if (options[name]) this[name].registerMany(options[name], { replace: options.replace === true });
    }
    if (options.freeze === true) this.freeze();
  }

  registry(kind) {
    const registry = this[String(kind || '')];
    if (!(registry instanceof ExtensionRegistry)) {
      throw new RawMongoConfigurationError(`Unknown RawMongo extension registry '${kind}'.`);
    }
    return registry;
  }

  register(kind, name, value, options = {}) {
    this.registry(kind).register(name, value, options);
    return this;
  }

  get(kind, name) { return this.registry(kind).get(name); }
  require(kind, name) { return this.registry(kind).require(name); }

  freeze(kind = null) {
    if (kind) this.registry(kind).freeze();
    else for (const name of Object.keys(DEFAULT_LIMITS)) this[name].freeze();
    return this;
  }

  snapshot() {
    return Object.freeze(Object.fromEntries(
      Object.keys(DEFAULT_LIMITS).map((name) => [name, this[name].snapshot()]),
    ));
  }
}

export function createRawMongoExtensions(options = {}) {
  return new RawMongoExtensions(options);
}

export const RAWMONGO_EXTENSION_LIMITS = DEFAULT_LIMITS;
