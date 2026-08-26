'use strict';

import { CacheL2UnavailableError, CacheQueueOverflowError } from '../errors.js';

function method(client, ...names) {
  for (const name of names) if (typeof client?.[name] === 'function') return client[name].bind(client);
  return null;
}

function normalizeRange(result) {
  if (!Array.isArray(result)) return [];
  return result.map((entry) => {
    const id = Array.isArray(entry) ? entry[0] : entry?.id;
    const raw = Array.isArray(entry) ? entry[1] : entry?.message || entry?.fields;
    const fields = {};
    if (Array.isArray(raw)) for (let i = 0; i < raw.length; i += 2) fields[String(raw[i])] = raw[i + 1];
    else Object.assign(fields, raw || {});
    let envelope = null;
    try { envelope = JSON.parse(Buffer.isBuffer(fields.envelope) ? fields.envelope.toString('utf8') : String(fields.envelope || '{}')); } catch {}
    return { id, envelope, fields };
  }).filter((entry) => entry.id && entry.envelope);
}

/** Optional durable Redis Streams journal for missed invalidation recovery. */
export class RedisCacheInvalidationJournal {
  constructor(redis, options = {}) {
    if (!redis) throw new TypeError('RedisCacheInvalidationJournal requires a Redis client.');
    this.redis = redis;
    this.stream = options.stream || 'rawnode:cache:invalidation:journal';
    this.maxLength = Math.max(100, Number(options.maxLength) || 100_000);
    this.maxBytes = Math.max(1_024, Number(options.maxBytes) || 1024 * 1024);
    this.stats = { appended: 0, replayed: 0, rejected: 0, errors: 0 };
  }

  async append(envelope) {
    const text = JSON.stringify(envelope);
    const bytes = Buffer.byteLength(text);
    if (bytes > this.maxBytes) {
      this.stats.rejected++;
      throw new CacheQueueOverflowError(`Invalidation journal envelope exceeds maxBytes [${bytes} > ${this.maxBytes}].`);
    }
    const xadd = method(this.redis, 'xadd', 'xAdd');
    let id;
    if (xadd) id = await xadd(this.stream, 'MAXLEN', '~', this.maxLength, '*', 'id', envelope.id, 'envelope', text, 'createdAt', String(envelope.createdAt));
    else if (typeof this.redis.sendCommand === 'function') id = await this.redis.sendCommand(['XADD', this.stream, 'MAXLEN', '~', this.maxLength, '*', 'id', envelope.id, 'envelope', text, 'createdAt', String(envelope.createdAt)]);
    else throw new CacheL2UnavailableError('Redis client does not expose XADD.');
    this.stats.appended++;
    return id;
  }

  async replay(options = {}) {
    const count = Math.max(1, Number(options.count) || 1_000);
    const reverse = options.latest === true || options.reverse === true;
    let result;
    if (reverse && !options.afterId) {
      const end = options.end || '+';
      const start = options.start || '-';
      const xrevrange = method(this.redis, 'xrevrange', 'xRevRange');
      if (xrevrange) result = await xrevrange(this.stream, end, start, 'COUNT', count);
      else if (typeof this.redis.sendCommand === 'function') result = await this.redis.sendCommand(['XREVRANGE', this.stream, end, start, 'COUNT', count]);
      else throw new CacheL2UnavailableError('Redis client does not expose XREVRANGE.');
      result = Array.isArray(result) ? [...result].reverse() : result;
    } else {
      const start = options.afterId ? `(${options.afterId}` : (options.start || '-');
      const end = options.end || '+';
      const xrange = method(this.redis, 'xrange', 'xRange');
      if (xrange) result = await xrange(this.stream, start, end, 'COUNT', count);
      else if (typeof this.redis.sendCommand === 'function') result = await this.redis.sendCommand(['XRANGE', this.stream, start, end, 'COUNT', count]);
      else throw new CacheL2UnavailableError('Redis client does not expose XRANGE.');
    }
    const entries = normalizeRange(result);
    this.stats.replayed += entries.length;
    return entries;
  }

  snapshot() { return { stream: this.stream, maxLength: this.maxLength, maxBytes: this.maxBytes, stats: { ...this.stats } }; }
}

export default RedisCacheInvalidationJournal;
