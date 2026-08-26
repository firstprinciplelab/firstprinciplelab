'use strict';

// src/redis/features/codecs/index.js

import { Buffer } from 'node:buffer';
import { getCommandKeyIndexes } from '../../utils/keyspec.js';

function isBufferLike(value) {
  return Buffer.isBuffer(value) || value instanceof Uint8Array || value instanceof ArrayBuffer;
}

export const codecs = Object.freeze({
  string: Object.freeze({
    name: 'string',
    encode(value) { return value == null ? '' : String(value); },
    decode(value) { return value == null ? value : (Buffer.isBuffer(value) ? value.toString('utf8') : String(value)); },
  }),
  buffer: Object.freeze({
    name: 'buffer',
    encode(value) {
      if (Buffer.isBuffer(value)) return value;
      if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      if (value instanceof ArrayBuffer) return Buffer.from(value);
      return Buffer.from(String(value));
    },
    decode(value) { return value == null ? value : (Buffer.isBuffer(value) ? value : Buffer.from(String(value))); },
  }),
  json(options = {}) {
    return {
      name: 'json',
      encode(value) {
        const json = JSON.stringify(value, function rawNodeJsonCodecReplacer(key, item) {
          // Date and Buffer define toJSON(), so JSON.stringify transforms them
          // before invoking a replacer. Inspect the owning object to retain the
          // original value and preserve a lossless tagged representation.
          const original = this && typeof this === 'object' ? this[key] : item;
          if (typeof item === 'bigint') return options.bigint === 'number' ? Number(item) : { __rn: 'bigint', value: String(item) };
          if (Buffer.isBuffer(original)) return { __rn: 'buffer', value: original.toString('base64') };
          if (original instanceof Date) return { __rn: 'date', value: original.toISOString() };
          if (original instanceof Map) return { __rn: 'map', value: Array.from(original.entries()) };
          if (original instanceof Set) return { __rn: 'set', value: Array.from(original.values()) };
          return item;
        });
        return json === undefined ? 'undefined' : json;
      },
      decode(value) {
        if (value == null) return value;
        const text = Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
        if (text === 'undefined') return undefined;
        return JSON.parse(text, (_key, item) => {
          if (!item || typeof item !== 'object' || !item.__rn) return item;
          if (item.__rn === 'bigint') return BigInt(item.value);
          if (item.__rn === 'buffer') return Buffer.from(item.value, 'base64');
          if (item.__rn === 'map') return new Map(item.value);
          if (item.__rn === 'set') return new Set(item.value);
          if (item.__rn === 'date') return new Date(item.value);
          return item;
        });
      },
    };
  },
  number: Object.freeze({
    name: 'number',
    encode(value) { return String(Number(value)); },
    decode(value) { return value == null ? value : Number(Buffer.isBuffer(value) ? value.toString('utf8') : value); },
  }),
});

export class RedisCodecClient {
  constructor(client, codec = codecs.json()) {
    if (!client) throw new TypeError('RedisCodecClient requires a client.');
    if (!codec || typeof codec.encode !== 'function' || typeof codec.decode !== 'function') throw new TypeError('Redis codec requires encode() and decode().');
    this.client = client;
    this.codec = codec;
  }

  raw() { return this.client; }
  async set(key, value, ...args) { return this.client.sendCommand(['SET', key, await this.codec.encode(value), ...args]); }
  async get(key) { return this.codec.decode(await this.client.sendCommand(['GET', key])); }
  async mget(...keys) {
    const values = await this.client.sendCommand(['MGET', ...keys.flat()]);
    return Array.isArray(values) ? Promise.all(values.map((value) => this.codec.decode(value))) : values;
  }
  async hset(key, field, value) {
    if (field && typeof field === 'object' && !isBufferLike(field)) {
      const args = ['HSET', key];
      for (const [name, item] of Object.entries(field)) args.push(name, await this.codec.encode(item));
      return this.client.sendCommand(args);
    }
    return this.client.sendCommand(['HSET', key, field, await this.codec.encode(value)]);
  }
  async hget(key, field) { return this.codec.decode(await this.client.sendCommand(['HGET', key, field])); }
  async sendCommand(args, options = {}) {
    const result = await this.client.sendCommand(args, options);
    if (options.decode === false) return result;
    if (Array.isArray(result)) return Promise.all(result.map((value) => this.codec.decode(value)));
    return this.codec.decode(result);
  }
}

export class RedisNamespaceClient {
  constructor(client, prefix, options = {}) {
    if (!client) throw new TypeError('RedisNamespaceClient requires a client.');
    this.client = client;
    this.prefix = String(prefix || '').replace(/:+$/, '');
    this.separator = options.separator || ':';
    this.hashTag = options.hashTag === true ? this.prefix : options.hashTag;
    this.strict = options.strict === true;
    this.maxKeyBytes = Math.max(1, Number(options.maxKeyBytes) || 1024);
    this.tenant = options.tenant;
  }

  key(value) {
    const raw = Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
    const prefix = this.hashTag ? `{${this.hashTag}}${this.separator}${this.prefix}` : this.prefix;
    const key = prefix ? `${prefix}${this.separator}${raw}` : raw;
    const bytes = Buffer.byteLength(key);
    if (bytes > this.maxKeyBytes) {
      const error = new Error(`Redis namespaced key exceeds ${this.maxKeyBytes} bytes.`);
      error.code = 'REDIS_KEY_TOO_LONG';
      error.details = { bytes, maxKeyBytes: this.maxKeyBytes, prefix: this.prefix, tenant: this.tenant };
      throw error;
    }
    return key;
  }

  async sendCommand(args, options = {}) {
    return this.client.sendCommand(prefixCommand(args, (key) => this.key(key), this.strict), options);
  }
  set(key, value, ...args) { return this.sendCommand(['SET', key, value, ...args]); }
  get(key) { return this.sendCommand(['GET', key]); }
  del(...keys) { return this.sendCommand(['DEL', ...keys.flat()]); }
  exists(...keys) { return this.sendCommand(['EXISTS', ...keys.flat()]); }
  expire(key, seconds) { return this.sendCommand(['EXPIRE', key, seconds]); }
  hset(key, ...args) { return this.sendCommand(['HSET', key, ...args]); }
  hget(key, field) { return this.sendCommand(['HGET', key, field]); }
  chain(key, options = {}) { return this.client.chain(this.key(key), options); }
  namespace(child, options = {}) {
    return new RedisNamespaceClient(this.client, `${this.prefix}${this.separator}${child}`, {
      separator: this.separator,
      strict: options.strict ?? this.strict,
      hashTag: options.hashTag ?? this.hashTag,
      maxKeyBytes: options.maxKeyBytes ?? this.maxKeyBytes,
      tenant: options.tenant ?? this.tenant,
      ...options,
    });
  }
  withCodec(codec) { return new RedisCodecClient(this, codec); }
}

function prefixCommand(args, prefix, strict) {
  if (!Array.isArray(args) || !args.length) throw new TypeError('Redis command must be a non-empty array.');
  const out = args.slice();
  const indexes = getCommandKeyIndexes(args, { unknown: strict ? 'reject' : 'fallback' });
  for (const index of indexes) out[index] = prefix(out[index]);
  return out;
}
