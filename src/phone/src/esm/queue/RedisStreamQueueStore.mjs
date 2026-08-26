'use strict';

import { createId, safeClone } from '../support/utilities.mjs';

function method(client, ...names) {
  for (const name of names) if (typeof client?.[name] === 'function') return client[name].bind(client);
  return null;
}

function stringValue(value) { return Buffer.isBuffer(value) ? value.toString('utf8') : String(value); }
function numberValue(value, fallback = 0) {
  const number = Number(Buffer.isBuffer(value) ? value.toString('utf8') : value);
  return Number.isFinite(number) ? number : fallback;
}
function safeError(error) {
  return error ? {
    name: error.name || 'Error', code: error.code || null,
    message: String(error.message || error), retryable: error.retryable === true,
    ambiguous: error.ambiguous === true, at: Date.now(),
  } : null;
}

function normalizeEntries(result) {
  if (!Array.isArray(result)) return [];
  const output = [];
  const streams = result.length >= 2 && typeof result[0] === 'string' && Array.isArray(result[1])
    ? [[null, result[1]]]
    : result;
  for (const stream of streams) {
    const entries = Array.isArray(stream) ? stream[1] : stream?.messages || stream?.entries || [];
    for (const entry of entries || []) {
      const id = Array.isArray(entry) ? entry[0] : entry?.id;
      const raw = Array.isArray(entry) ? entry[1] : entry?.message || entry?.fields;
      if (!id || !raw) continue;
      const fields = {};
      if (Array.isArray(raw)) {
        for (let index = 0; index < raw.length; index += 2) fields[stringValue(raw[index])] = raw[index + 1];
      } else Object.assign(fields, raw);
      output.push({ id: stringValue(id), fields });
    }
  }
  return output;
}

function parseJob(entry) {
  const raw = entry?.fields?.job ?? entry?.fields?.payload;
  if (raw == null) return null;
  try { return { ...JSON.parse(stringValue(raw)), streamId: entry.id }; }
  catch { return null; }
}

const PROMOTE_DUE_SCRIPT = `
local ids = redis.call('zrangebyscore', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, ARGV[2])
local promoted = {}
for _, id in ipairs(ids) do
  local payload = redis.call('hget', KEYS[2], id)
  if payload then
    local streamId = redis.call('xadd', KEYS[3], 'MAXLEN', '~', ARGV[3], '*', 'job', payload)
    table.insert(promoted, streamId)
    redis.call('hdel', KEYS[2], id)
  end
  redis.call('zrem', KEYS[1], id)
end
return promoted`;

export class RedisStreamQueueStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisStreamQueueStore requires a Redis client');
    this.client = client;
    this.stream = options.stream || 'rawnode:phone:queue';
    this.deadStream = options.deadStream || `${this.stream}:dead`;
    this.scheduleKey = options.scheduleKey || `${this.stream}:scheduled`;
    this.payloadKey = options.payloadKey || `${this.stream}:payloads`;
    this.group = options.group || 'rawnode-phone';
    this.consumer = options.consumer || `phone-worker:${process.pid || 0}:${createId('consumer')}`;
    this.maxLength = Math.max(100, Number(options.maxLength || 100_000));
    this.blockMs = Math.max(0, Number(options.blockMs ?? 1_000));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 5));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 30_000));
    this.promoteBatchSize = Math.max(1, Number(options.promoteBatchSize || 100));
    this.deleteOnAck = options.deleteOnAck !== false;
    this.atomicPromotion = options.atomicPromotion !== false;
    this.closed = false;
    this._groupPromise = null;
    this._claimed = new Map();
    this.stats = { enqueued: 0, delayed: 0, promoted: 0, reserved: 0, reclaimed: 0, acknowledged: 0, retried: 0, deadLettered: 0, malformed: 0 };
  }

  async ensureGroup() {
    if (this._groupPromise) return this._groupPromise;
    this._groupPromise = (async () => {
      const fn = method(this.client, 'xgroup', 'xGroup');
      if (!fn) throw new TypeError('Redis client does not expose XGROUP');
      try { await fn('CREATE', this.stream, this.group, '0', 'MKSTREAM'); }
      catch (error) { if (!/BUSYGROUP/i.test(error?.message || '')) throw error; }
      return true;
    })().catch((error) => { this._groupPromise = null; throw error; });
    return this._groupPromise;
  }

  async enqueue(message, options = {}) {
    if (this.closed) throw Object.assign(new Error('Phone Redis queue is closed'), { code: 'PHONE_QUEUE_CLOSED' });
    const now = Date.now();
    const availableAt = new Date(options.availableAt || now).getTime();
    const job = {
      id: options.id || createId('phone_job'),
      message: typeof message?.toJSON === 'function' ? message.toJSON() : safeClone(message),
      status: 'pending',
      priority: numberValue(options.priority ?? message?.priority, 0),
      availableAt: Number.isFinite(availableAt) ? availableAt : now,
      attempts: Math.max(0, numberValue(options.attempts, 0)),
      maxAttempts: Math.max(1, numberValue(options.maxAttempts, this.maxAttempts)),
      tenantId: options.tenantId ?? message?.tenantId ?? null,
      createdAt: numberValue(options.createdAt, now),
      updatedAt: now,
      lastError: options.lastError || null,
    };
    const published = await this._publish(job);
    this.stats.enqueued += 1;
    return { ...safeClone(job), ...published };
  }

  async _publish(job) {
    if (job.availableAt > Date.now()) return this._schedule(job);
    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!xadd) throw new TypeError('Redis client does not expose XADD');
    const streamId = await xadd(this.stream, 'MAXLEN', '~', this.maxLength, '*', 'job', JSON.stringify(job));
    return { streamId: stringValue(streamId), delayed: false };
  }

  async _schedule(job) {
    const hset = method(this.client, 'hset', 'hSet');
    const zadd = method(this.client, 'zadd', 'zAdd');
    if (!hset || !zadd) throw new TypeError('Redis client must expose HSET and ZADD for delayed jobs');
    const serialized = JSON.stringify(job);
    const pipeline = method(this.client, 'pipeline');
    if (pipeline) {
      try { await pipeline([['HSET', this.payloadKey, job.id, serialized], ['ZADD', this.scheduleKey, job.availableAt, job.id]]); }
      catch { await hset(this.payloadKey, job.id, serialized); await zadd(this.scheduleKey, job.availableAt, job.id); }
    } else { await hset(this.payloadKey, job.id, serialized); await zadd(this.scheduleKey, job.availableAt, job.id); }
    this.stats.delayed += 1;
    return { streamId: null, delayed: true };
  }

  async promoteDue(options = {}) {
    const now = numberValue(options.now, Date.now());
    const limit = Math.max(1, numberValue(options.limit, this.promoteBatchSize));
    if (this.atomicPromotion) {
      const result = await this._promoteWithScript(now, limit).catch((error) => {
        if (!/CROSSSLOT|unknown command|unsupported|not expose/i.test(error?.message || '')) throw error;
        return null;
      });
      if (result) { this.stats.promoted += result.length; return result.length; }
    }
    const count = await this._promoteFallback(now, limit);
    this.stats.promoted += count;
    return count;
  }

  async _promoteWithScript(now, limit) {
    const evalFn = method(this.client, 'eval');
    if (evalFn) return await evalFn(PROMOTE_DUE_SCRIPT, 3, this.scheduleKey, this.payloadKey, this.stream, now, limit, this.maxLength) || [];
    const send = method(this.client, 'sendCommand', 'command');
    if (!send) return null;
    return await send(['EVAL', PROMOTE_DUE_SCRIPT, 3, this.scheduleKey, this.payloadKey, this.stream, now, limit, this.maxLength]) || [];
  }

  async _promoteFallback(now, limit) {
    const range = method(this.client, 'zrangebyscore', 'zRangeByScore');
    const hget = method(this.client, 'hget', 'hGet');
    const hdel = method(this.client, 'hdel', 'hDel');
    const zrem = method(this.client, 'zrem', 'zRem');
    const zadd = method(this.client, 'zadd', 'zAdd');
    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!range || !hget || !hdel || !zrem || !zadd || !xadd) throw new TypeError('Redis client lacks delayed queue commands');
    let ids;
    try { ids = await range(this.scheduleKey, '-inf', now, 'LIMIT', 0, limit); }
    catch { ids = await range(this.scheduleKey, '-inf', now, { LIMIT: { offset: 0, count: limit } }); }
    let promoted = 0;
    for (const value of ids || []) {
      const id = stringValue(value);
      const serialized = await hget(this.payloadKey, id);
      if (serialized == null) { await zrem(this.scheduleKey, id); continue; }
      const removed = numberValue(await zrem(this.scheduleKey, id));
      if (removed <= 0) continue;
      try {
        await xadd(this.stream, 'MAXLEN', '~', this.maxLength, '*', 'job', stringValue(serialized));
        await hdel(this.payloadKey, id);
        promoted += 1;
      } catch (error) {
        let parsed; try { parsed = JSON.parse(stringValue(serialized)); } catch { parsed = null; }
        await zadd(this.scheduleKey, parsed?.availableAt || now, id);
        throw error;
      }
    }
    return promoted;
  }

  async reserve(options = {}) {
    if (this.closed) return [];
    await this.ensureGroup();
    const limit = Math.max(1, numberValue(options.limit, 1));
    const workerId = options.workerId || options.owner || this.consumer;
    const leaseMs = Math.max(1_000, numberValue(options.leaseMs, this.leaseMs));
    await this.promoteDue({ limit: Math.max(limit, this.promoteBatchSize) });
    const jobs = [];
    const seen = new Set();
    for (const job of await this._reclaim(workerId, leaseMs, limit)) { if (!seen.has(job.streamId)) { seen.add(job.streamId); jobs.push(job); } }
    if (jobs.length < limit) for (const job of await this._read(workerId, limit - jobs.length, options.blockMs)) { if (!seen.has(job.streamId)) { seen.add(job.streamId); jobs.push(job); } }
    for (const job of jobs) this._claimed.set(job.streamId, job);
    this.stats.reserved += jobs.length;
    return jobs;
  }

  async claim(options = {}) { return this.reserve(options); }

  async _reclaim(workerId, leaseMs, limit) {
    const fn = method(this.client, 'xautoclaim', 'xAutoClaim');
    if (!fn) return [];
    try {
      const result = await fn(this.stream, this.group, workerId, leaseMs, '0-0', 'COUNT', limit);
      const jobs = this._entriesToJobs(normalizeEntries(result), workerId);
      this.stats.reclaimed += jobs.length;
      return jobs;
    } catch (error) {
      if (/unknown command|syntax|unsupported/i.test(error?.message || '')) return [];
      throw error;
    }
  }

  async _read(workerId, limit, blockMs = this.blockMs) {
    const fn = method(this.client, 'xreadgroup', 'xReadGroup');
    if (!fn) throw new TypeError('Redis client does not expose XREADGROUP');
    const args = ['GROUP', this.group, workerId, 'COUNT', limit];
    const block = Math.max(0, numberValue(blockMs, this.blockMs));
    if (block > 0) args.push('BLOCK', block);
    args.push('STREAMS', this.stream, '>');
    return this._entriesToJobs(normalizeEntries(await fn(...args)), workerId);
  }

  _entriesToJobs(entries, workerId) {
    const jobs = [];
    for (const entry of entries) {
      const stored = parseJob(entry);
      if (!stored) { this.stats.malformed += 1; continue; }
      jobs.push({ ...stored, attempts: numberValue(stored.attempts, 0) + 1, status: 'reserved', workerId, leaseUntil: Date.now() + this.leaseMs });
    }
    return jobs;
  }

  async ack(id) {
    const streamId = String(id);
    const xack = method(this.client, 'xack', 'xAck');
    if (!xack) return 0;
    const acknowledged = numberValue(await xack(this.stream, this.group, streamId));
    if (acknowledged > 0 && this.deleteOnAck) await method(this.client, 'xdel', 'xDel')?.(this.stream, streamId);
    this._claimed.delete(streamId);
    this.stats.acknowledged += acknowledged;
    return acknowledged;
  }

  async fail(jobOrId, error, options = {}) {
    const streamId = typeof jobOrId === 'object' ? String(jobOrId.streamId || jobOrId.id) : String(jobOrId);
    let job = typeof jobOrId === 'object' ? jobOrId : this._claimed.get(streamId);
    if (!job) job = await this._loadJob(streamId);
    if (!job) { await this.ack(streamId); return null; }
    const attempts = Math.max(1, numberValue(job.attempts, 1));
    const maxAttempts = Math.max(1, numberValue(options.maxAttempts, job.maxAttempts || this.maxAttempts));
    const next = { ...job, streamId: undefined, workerId: null, leaseUntil: 0, status: 'pending', attempts, updatedAt: Date.now(), lastError: safeError(error) };
    if (options.deadLetter === true || attempts >= maxAttempts) {
      await this._deadLetter(streamId, next, error);
      await this.ack(streamId);
      this.stats.deadLettered += 1;
      return { ...safeClone(next), status: 'failed', deadLettered: true };
    }
    next.availableAt = numberValue(options.retryAt ?? options.availableAt, Date.now() + Math.max(0, numberValue(options.delayMs, 1_000)));
    const published = await this._publish(next);
    await this.ack(streamId);
    this.stats.retried += 1;
    return { ...safeClone(next), ...published, deadLettered: false };
  }

  async _loadJob(streamId) {
    const xrange = method(this.client, 'xrange', 'xRange');
    if (!xrange) return null;
    let result;
    try { result = await xrange(this.stream, streamId, streamId, 'COUNT', 1); }
    catch { result = await xrange(this.stream, streamId, streamId, { COUNT: 1 }); }
    const entries = normalizeEntries([[this.stream, result || []]]);
    const stored = entries.length ? parseJob(entries[0]) : null;
    return stored ? { ...stored, attempts: numberValue(stored.attempts, 0) + 1 } : null;
  }

  async _deadLetter(streamId, job, error) {
    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!xadd) throw new TypeError('Redis client does not expose XADD for dead-lettering');
    await xadd(this.deadStream, 'MAXLEN', '~', this.maxLength, '*', 'sourceId', streamId, 'job', JSON.stringify(job), 'error', JSON.stringify(safeError(error)), 'failedAt', String(Date.now()));
  }

  async heartbeat(id, workerId = this.consumer) {
    const xclaim = method(this.client, 'xclaim', 'xClaim');
    if (!xclaim) return false;
    const result = await xclaim(this.stream, this.group, workerId, 0, String(id), 'JUSTID');
    return Array.isArray(result) ? result.length > 0 : Boolean(result);
  }

  async get(id) {
    for (const job of this._claimed.values()) if (job.id === String(id) || job.streamId === String(id)) return safeClone(job);
    return null;
  }

  async failed(options = {}) {
    const xrange = method(this.client, 'xrange', 'xRange');
    if (!xrange) return [];
    const limit = Math.max(1, numberValue(options.limit, 100));
    let result;
    try { result = await xrange(this.deadStream, '-', '+', 'COUNT', limit); }
    catch { result = await xrange(this.deadStream, '-', '+', { COUNT: limit }); }
    return normalizeEntries([[this.deadStream, result || []]]).map((entry) => {
      let job = null; let cause = null;
      try { job = JSON.parse(stringValue(entry.fields.job || '{}')); } catch {}
      try { cause = JSON.parse(stringValue(entry.fields.error || '{}')); } catch {}
      return { deadLetterId: entry.id, sourceId: entry.fields.sourceId ? stringValue(entry.fields.sourceId) : null, job, error: cause };
    });
  }

  async retryFailed(deadLetterId, options = {}) {
    const xrange = method(this.client, 'xrange', 'xRange');
    const xdel = method(this.client, 'xdel', 'xDel');
    if (!xrange) return null;
    let result;
    try { result = await xrange(this.deadStream, String(deadLetterId), String(deadLetterId), 'COUNT', 1); }
    catch { result = await xrange(this.deadStream, String(deadLetterId), String(deadLetterId), { COUNT: 1 }); }
    const entries = normalizeEntries([[this.deadStream, result || []]]);
    if (!entries.length) return null;
    let job; try { job = JSON.parse(stringValue(entries[0].fields.job)); } catch { return null; }
    const next = { ...job, attempts: options.resetAttempts === false ? numberValue(job.attempts, 0) : 0, availableAt: numberValue(options.availableAt, Date.now()), status: 'pending', lastError: null, updatedAt: Date.now() };
    const published = await this._publish(next);
    await xdel?.(this.deadStream, String(deadLetterId));
    return { ...safeClone(next), ...published };
  }

  async size() {
    const xlen = method(this.client, 'xlen', 'xLen');
    const zcard = method(this.client, 'zcard', 'zCard');
    const ready = xlen ? await xlen(this.stream) : 0;
    const delayed = zcard ? await zcard(this.scheduleKey) : 0;
    return numberValue(ready) + numberValue(delayed);
  }

  async wait(timeoutMs = this.blockMs, signal = null) {
    if (signal?.aborted) return false;
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), Math.max(0, Number(timeoutMs) || 0));
      timer.unref?.();
      signal?.addEventListener?.('abort', () => { clearTimeout(timer); resolve(false); }, { once: true });
    });
  }

  snapshot() {
    return { type: 'redis-stream', stream: this.stream, deadStream: this.deadStream, scheduleKey: this.scheduleKey, payloadKey: this.payloadKey, group: this.group, consumer: this.consumer, leaseMs: this.leaseMs, atomicPromotion: this.atomicPromotion, claimedLocally: this._claimed.size, stats: { ...this.stats } };
  }

  async close() { this.closed = true; this._claimed.clear(); }
}

export default RedisStreamQueueStore;
