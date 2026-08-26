'use strict';

// src/session/serializer.js
// Bounded, prototype-safe session serialization with one canonical preparation path.

import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { SessionSerializationError } from './errors.js';

export { SessionSerializationError } from './errors.js';

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function bytes(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (value instanceof Uint8Array) return value.byteLength;
  return Buffer.byteLength(String(value));
}

export function safeClone(value) {
  if (value == null || typeof value !== 'object') return value;
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch {}
  }
  return JSON.parse(JSON.stringify(value));
}

export class SessionSerializer {
  constructor(options = {}) {
    this.maxDepth = bounded(options.maxDepth, 24, 1);
    this.maxKeys = bounded(options.maxKeys, 4096, 1);
    this.maxArrayItems = bounded(options.maxArrayItems, 100_000, 1);
    this.maxNodes = bounded(options.maxNodes, 200_000, 1);
    this.maxWorkUnits = bounded(options.maxWorkUnits, 500_000, 1);
    this.maxKeyBytes = bounded(options.maxKeyBytes, 1024, 1);
    this.maxValueBytes = bounded(options.maxValueBytes, 64 * 1024, 1);
    this.maxSessionBytes = bounded(options.maxSessionBytes, 256 * 1024, 1);
    this.mode = options.mode === 'reject' ? 'reject' : 'strip';
    this.allowDate = options.allowDate !== false;
    this.getterPolicy = ['skip', 'reject', 'invoke'].includes(options.getterPolicy) ? options.getterPolicy : 'skip';
    this.toJSONPolicy = ['allow', 'reject', 'skip'].includes(options.toJSONPolicy) ? options.toJSONPolicy : 'allow';
    this.hash = options.hash === true;
  }

  sanitize(value, options = {}) {
    const state = {
      seen: new WeakSet(),
      keys: 0,
      nodes: 0,
      work: 0,
      path: '$',
    };
    const result = this._sanitize(value, 0, state, options);
    return result === undefined ? Object.create(null) : result;
  }

  prepare(value, options = {}) {
    const data = options.sanitized === true ? value : this.sanitize(value, options);
    let json;
    try { json = JSON.stringify(data); }
    catch (cause) {
      throw new SessionSerializationError('Session payload could not be encoded as JSON.', {
        code: 'SESSION_JSON_ENCODE_FAILED', cause,
      });
    }
    const byteLength = Buffer.byteLength(json);
    if (byteLength > this.maxSessionBytes) {
      throw new SessionSerializationError(`Session payload exceeds maxSessionBytes (${byteLength} > ${this.maxSessionBytes}).`, {
        code: 'SESSION_MAX_BYTES',
        details: { bytes: byteLength, maxSessionBytes: this.maxSessionBytes },
      });
    }
    return Object.freeze({
      data,
      json,
      bytes: byteLength,
      hash: options.hash === true || this.hash ? createHash('sha256').update(json).digest('hex') : null,
    });
  }

  encode(value) { return this.prepare(value).json; }

  decode(payload) {
    if (payload == null || payload === '') return Object.create(null);
    const json = Buffer.isBuffer(payload) || payload instanceof Uint8Array
      ? Buffer.from(payload).toString('utf8')
      : String(payload);
    const byteLength = Buffer.byteLength(json);
    if (byteLength > this.maxSessionBytes) {
      throw new SessionSerializationError('Encoded session payload exceeds maxSessionBytes.', {
        code: 'SESSION_MAX_BYTES',
        details: { bytes: byteLength, maxSessionBytes: this.maxSessionBytes },
      });
    }
    let parsed;
    try { parsed = JSON.parse(json); }
    catch (cause) {
      throw new SessionSerializationError('Encoded session payload is invalid JSON.', { code: 'SESSION_JSON_DECODE_FAILED', cause });
    }
    return this.sanitize(parsed);
  }

  sizeOf(value) { return this.prepare(value).bytes; }

  _work(state, amount = 1) {
    state.work += amount;
    if (state.work > this.maxWorkUnits) {
      throw new SessionSerializationError(`Session serialization exceeds maxWorkUnits (${this.maxWorkUnits}).`, {
        code: 'SESSION_WORK_BUDGET_EXCEEDED',
        details: { maxWorkUnits: this.maxWorkUnits, path: state.path },
      });
    }
  }

  _failOrStrip(message, code, details = {}) {
    if (this.mode === 'reject') throw new SessionSerializationError(message, { code, details });
    return undefined;
  }

  _sanitize(value, depth, state, options) {
    this._work(state);
    if (value == null) return value;

    const type = typeof value;
    if (type === 'string') {
      const length = bytes(value);
      if (length > this.maxValueBytes) return this._failOrStrip(`Session string exceeds maxValueBytes (${length} > ${this.maxValueBytes}).`, 'SESSION_VALUE_TOO_LARGE', { bytes: length, path: state.path });
      return value;
    }
    if (type === 'number') return Number.isFinite(value) ? value : null;
    if (type === 'boolean') return value;
    if (type === 'bigint') return value.toString();
    if (type === 'undefined' || type === 'function' || type === 'symbol') return this._failOrStrip(`Unsupported session value type: ${type}.`, 'SESSION_UNSUPPORTED_TYPE', { type, path: state.path });

    state.nodes++;
    if (state.nodes > this.maxNodes) throw new SessionSerializationError(`Session graph exceeds maxNodes (${this.maxNodes}).`, { code: 'SESSION_TOO_MANY_NODES', details: { maxNodes: this.maxNodes, path: state.path } });
    if (depth >= this.maxDepth) return this._failOrStrip(`Session object exceeds maxDepth (${this.maxDepth}).`, 'SESSION_TOO_DEEP', { maxDepth: this.maxDepth, path: state.path });
    if (state.seen.has(value)) return this._failOrStrip('Circular session value detected.', 'SESSION_CIRCULAR', { path: state.path });

    if (value instanceof Date) return this.allowDate ? value.toISOString() : this._failOrStrip('Date values are not allowed in session data.', 'SESSION_DATE_NOT_ALLOWED', { path: state.path });
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
      const length = bytes(value);
      if (length > this.maxValueBytes) return this._failOrStrip(`Binary session value exceeds maxValueBytes (${length} > ${this.maxValueBytes}).`, 'SESSION_VALUE_TOO_LARGE', { bytes: length, path: state.path });
      return Buffer.from(value).toString('base64url');
    }

    state.seen.add(value);
    try {
      if (Array.isArray(value)) {
        if (value.length > this.maxArrayItems) {
          return this._failOrStrip(`Session array exceeds maxArrayItems (${value.length} > ${this.maxArrayItems}).`, 'SESSION_TOO_MANY_ARRAY_ITEMS', { items: value.length, path: state.path });
        }
        const output = new Array(value.length);
        for (let index = 0; index < value.length; index++) {
          const previousPath = state.path;
          state.path = `${previousPath}[${index}]`;
          const next = this._sanitize(value[index], depth + 1, state, options);
          state.path = previousPath;
          output[index] = next === undefined ? null : next;
        }
        return output;
      }

      if (!isPlainObject(value)) {
        const toJSON = typeof value.toJSON === 'function' ? value.toJSON : null;
        if (toJSON && this.toJSONPolicy === 'allow') {
          let converted;
          try { converted = toJSON.call(value); }
          catch (cause) { return this._failOrStrip('Session toJSON() failed.', 'SESSION_TO_JSON_FAILED', { cause: cause?.message, path: state.path }); }
          state.seen.delete(value);
          return this._sanitize(converted, depth + 1, state, options);
        }
        if (toJSON && this.toJSONPolicy === 'reject') return this._failOrStrip('toJSON() objects are not allowed in session data.', 'SESSION_TO_JSON_REJECTED', { path: state.path });
        return this._failOrStrip(`Unsupported session object type: ${value.constructor?.name || 'Object'}.`, 'SESSION_UNSUPPORTED_OBJECT', { type: value.constructor?.name || 'Object', path: state.path });
      }

      const output = Object.create(null);
      for (const key of Object.keys(value)) {
        if (DANGEROUS_KEYS.has(key)) continue;
        const keyBytes = bytes(key);
        if (keyBytes > this.maxKeyBytes) {
          const result = this._failOrStrip(`Session key exceeds maxKeyBytes (${keyBytes} > ${this.maxKeyBytes}).`, 'SESSION_KEY_TOO_LARGE', { key, bytes: keyBytes, path: state.path });
          if (result === undefined) continue;
        }
        state.keys++;
        if (state.keys > this.maxKeys) throw new SessionSerializationError(`Session object exceeds maxKeys (${this.maxKeys}).`, { code: 'SESSION_TOO_MANY_KEYS', details: { maxKeys: this.maxKeys, path: state.path } });

        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor?.get) {
          if (this.getterPolicy === 'skip') continue;
          if (this.getterPolicy === 'reject') return this._failOrStrip('Getter-backed session properties are not allowed.', 'SESSION_GETTER_REJECTED', { key, path: state.path });
        }

        let child;
        try { child = descriptor?.get ? descriptor.get.call(value) : value[key]; }
        catch (cause) { return this._failOrStrip('Session property getter threw an error.', 'SESSION_GETTER_FAILED', { key, cause: cause?.message, path: state.path }); }
        const previousPath = state.path;
        state.path = `${previousPath}.${key}`;
        const next = this._sanitize(child, depth + 1, state, options);
        state.path = previousPath;
        if (next !== undefined) output[key] = next;
      }
      return output;
    } finally {
      state.seen.delete(value);
    }
  }
}

function bounded(value, fallback, minimum = 0) {
  const normalized = Number(value);
  return Number.isSafeInteger(normalized) && normalized >= minimum ? normalized : fallback;
}

export function createSessionSerializer(options = {}) { return new SessionSerializer(options); }
export default SessionSerializer;
