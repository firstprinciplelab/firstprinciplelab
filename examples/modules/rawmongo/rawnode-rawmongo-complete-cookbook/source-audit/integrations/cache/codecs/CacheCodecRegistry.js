'use strict';

import v8 from 'node:v8';
import { CacheSerializationError } from '../errors.js';

export const CACHE_CODEC = Object.freeze({
  BUFFER: 1,
  STRING: 2,
  NUMBER: 3,
  BOOLEAN: 4,
  NULL: 5,
  BIGINT: 6,
  DATE: 7,
  JSON: 8,
  STRUCTURED: 9,
});

function codecError(message, options = {}) {
  return new CacheSerializationError(message, { ...options, stage: options.stage || 'codec' });
}

/**
 * Bounded, freezeable first-party codec registry. The native codecs cover all
 * values already supported by RawNode Cache and add a Node-core structured
 * fallback without introducing dependencies.
 */
export class CacheCodecRegistry {
  constructor(options = {}) {
    this.maxCodecs = Math.max(16, Number(options.maxCodecs) || 256);
    this._byId = new Map();
    this._byName = new Map();
    this._ordered = [];
    this._frozen = false;
    this._installNative();
  }

  register(codec, options = {}) {
    if (this._frozen) throw codecError('Cache codec registry is frozen.', { code: 'CACHE_CODEC_REGISTRY_FROZEN' });
    if (!codec || !Number.isSafeInteger(codec.id) || codec.id < 1 || codec.id > 255) {
      throw codecError('Cache codec requires an integer id between 1 and 255.', { code: 'CACHE_CODEC_ID_INVALID' });
    }
    const name = String(codec.name || '').trim();
    if (!name || typeof codec.test !== 'function' || typeof codec.encode !== 'function' || typeof codec.decode !== 'function') {
      throw codecError('Cache codec must expose name, test(), encode(), and decode().', { code: 'CACHE_CODEC_INVALID' });
    }
    if (this._byId.size >= this.maxCodecs && !this._byId.has(codec.id)) {
      throw codecError(`Cache codec registry exceeds maxCodecs [${this.maxCodecs}].`, { code: 'CACHE_CODEC_LIMIT' });
    }
    if (!options.replace && (this._byId.has(codec.id) || this._byName.has(name))) {
      throw codecError(`Cache codec [${name}] or id [${codec.id}] is already registered.`, { code: 'CACHE_CODEC_DUPLICATE' });
    }

    const normalized = Object.freeze({
      id: codec.id,
      name,
      version: Number.isSafeInteger(codec.version) ? codec.version : 1,
      priority: Number.isFinite(codec.priority) ? Number(codec.priority) : 0,
      test: codec.test,
      encode: codec.encode,
      decode: codec.decode,
    });

    const oldById = this._byId.get(normalized.id);
    const oldByName = this._byName.get(normalized.name);
    if (oldById) this._remove(oldById);
    if (oldByName && oldByName !== oldById) this._remove(oldByName);

    this._byId.set(normalized.id, normalized);
    this._byName.set(normalized.name, normalized);
    this._ordered.push(normalized);
    this._ordered.sort((a, b) => b.priority - a.priority || a.id - b.id);
    return this;
  }

  _remove(codec) {
    this._byId.delete(codec.id);
    this._byName.delete(codec.name);
    const index = this._ordered.indexOf(codec);
    if (index !== -1) this._ordered.splice(index, 1);
  }

  get(idOrName) {
    return typeof idOrName === 'number'
      ? this._byId.get(idOrName) || null
      : this._byName.get(String(idOrName)) || null;
  }

  names() { return this._ordered.map((codec) => codec.name); }
  freeze() { this._frozen = true; return this; }
  get frozen() { return this._frozen; }

  encode(value, options = {}) {
    const requested = options.codec ? this.get(options.codec) : null;
    const codecs = requested ? [requested] : this._ordered;
    let lastError = null;
    for (const codec of codecs) {
      let matched = false;
      try { matched = codec.test(value, options) === true; }
      catch (error) { lastError = error; continue; }
      if (!matched) continue;
      try {
        const payload = codec.encode(value, options);
        if (!Buffer.isBuffer(payload) && !(payload instanceof Uint8Array)) {
          throw codecError(`Codec [${codec.name}] encode() must return Buffer or Uint8Array.`, { code: 'CACHE_CODEC_OUTPUT_INVALID' });
        }
        return { codecId: codec.id, codecName: codec.name, codecVersion: codec.version, payload: Buffer.from(payload) };
      } catch (error) {
        lastError = error;
        if (requested) break;
      }
    }
    throw codecError('No cache codec could encode the supplied value.', {
      code: 'CACHE_CODEC_UNSUPPORTED_VALUE',
      cause: lastError,
      details: { type: value === null ? 'null' : typeof value, constructor: value?.constructor?.name || null },
    });
  }

  decode(codecId, payload, options = {}) {
    const codec = this.get(Number(codecId));
    if (!codec) {
      throw codecError(`Unknown cache codec id [${codecId}].`, {
        code: 'CACHE_CODEC_UNKNOWN',
        details: { codecId },
      });
    }
    try { return codec.decode(Buffer.from(payload), options); }
    catch (cause) {
      throw codecError(`Codec [${codec.name}] failed to decode a cache payload.`, {
        code: 'CACHE_CODEC_DECODE_FAILED',
        cause,
        details: { codecId: codec.id, codec: codec.name },
      });
    }
  }

  _installNative() {
    this.register({
      id: CACHE_CODEC.BUFFER,
      name: 'buffer',
      priority: 100,
      test: (value) => Buffer.isBuffer(value) || value instanceof Uint8Array,
      encode: (value) => Buffer.from(value),
      decode: (payload) => Buffer.from(payload),
    });
    this.register({
      id: CACHE_CODEC.STRING,
      name: 'string',
      priority: 90,
      test: (value) => typeof value === 'string',
      encode: (value) => Buffer.from(value, 'utf8'),
      decode: (payload) => payload.toString('utf8'),
    });
    this.register({
      id: CACHE_CODEC.NUMBER,
      name: 'number',
      priority: 90,
      test: (value) => typeof value === 'number',
      encode: (value) => { const out = Buffer.allocUnsafe(8); out.writeDoubleBE(value, 0); return out; },
      decode: (payload) => { if (payload.length !== 8) throw new RangeError('Number payload must be 8 bytes.'); return payload.readDoubleBE(0); },
    });
    this.register({
      id: CACHE_CODEC.BOOLEAN,
      name: 'boolean',
      priority: 90,
      test: (value) => typeof value === 'boolean',
      encode: (value) => Buffer.from([value ? 1 : 0]),
      decode: (payload) => payload[0] === 1,
    });
    this.register({
      id: CACHE_CODEC.NULL,
      name: 'null',
      priority: 100,
      test: (value) => value === null,
      encode: () => Buffer.alloc(0),
      decode: () => null,
    });
    this.register({
      id: CACHE_CODEC.BIGINT,
      name: 'bigint',
      priority: 90,
      test: (value) => typeof value === 'bigint',
      encode: (value) => Buffer.from(value.toString(), 'utf8'),
      decode: (payload) => BigInt(payload.toString('utf8')),
    });
    this.register({
      id: CACHE_CODEC.DATE,
      name: 'date',
      priority: 95,
      test: (value) => value instanceof Date,
      encode: (value) => { const out = Buffer.allocUnsafe(8); out.writeDoubleBE(value.getTime(), 0); return out; },
      decode: (payload) => { if (payload.length !== 8) throw new RangeError('Date payload must be 8 bytes.'); return new Date(payload.readDoubleBE(0)); },
    });
    this.register({
      id: CACHE_CODEC.JSON,
      name: 'json',
      priority: 20,
      test: (value) => value && typeof value === 'object',
      encode: (value) => Buffer.from(JSON.stringify(value), 'utf8'),
      decode: (payload) => JSON.parse(payload.toString('utf8')),
    });
    this.register({
      id: CACHE_CODEC.STRUCTURED,
      name: 'structured',
      priority: 10,
      test: (value) => value !== undefined,
      encode: (value) => v8.serialize(value),
      decode: (payload) => v8.deserialize(payload),
    });
  }
}

export default CacheCodecRegistry;
