"use strict";

const { createId, serializeForStore, safeError } = require('../support/utilities.cjs');

function method(client, ...names) {
  for (const name of names) {
    if (typeof client?.[name] === 'function') return client[name].bind(client);
  }
  return null;
}

function stringValue(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value);
}

function numberValue(value, fallback = 0) {
  const number = Number(Buffer.isBuffer(value) ? value.toString('utf8') : value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeEntries(result) {
  if (!Array.isArray(result)) return [];
  const output = [];

  // XAUTOCLAIM returns [next-start-id, entries, deleted-ids].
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
        for (let index = 0; index < raw.length; index += 2) {
          fields[stringValue(raw[index])] = raw[index + 1];
        }
      } else {
        Object.assign(fields, raw);
      }
      output.push({ id: stringValue(id), fields });
    }
  }
  return output;
}

function parseJob(entry) {
  const raw = entry?.fields?.job ?? entry?.fields?.payload;
  if (raw == null) return null;
  try {
    const job = JSON.parse(stringValue(raw));
    return { ...job, streamId: entry.id };
  } catch {
    return null;
  }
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

class RedisStreamQueueStore {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('Redis client is required.');

    this.client = client;
    this.stream = options.stream || 'rawnode:phone:queue';
    this.deadStream = options.deadStream || `${this.stream}:dead`;
    this.scheduleKey = options.scheduleKey || `${this.stream}:scheduled`;
    this.payloadKey = options.payloadKey || `${this.stream}:payloads`;
    this.group = options.group || 'rawnode-phone';
    this.consumer = options.consumer || `phone-worker:${process.pid}:${createId('consumer')}`;
    this.maxLength = Math.max(100, Number(options.maxLength || 100_000));
    this.blockMs = Math.max(0, Number(options.blockMs ?? 1_000));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 8));
    this.leaseMs = Math.max(1_000, Number(options.leaseMs || 30_000));
    this.promoteBatchSize = Math.max(1, Number(options.promoteBatchSize || 100));
    this.deleteOnAck = options.deleteOnAck !== false;
    this.atomicPromotion = options.atomicPromotion !== false;
    this.closed = false;
    this._groupPromise = null;
    this._claimed = new Map();
    this.stats = {
      enqueued: 0,
      delayed: 0,
      promoted: 0,
      claimed: 0,
      reclaimed: 0,
      acknowledged: 0,
      retried: 0,
      deadLettered: 0,
      malformed: 0,
      errors: 0,
    };
  }

  async ensureGroup() {
    if (this._groupPromise) return this._groupPromise;
    this._groupPromise = (async () => {
      const fn = method(this.client, 'xgroup', 'xGroup');
      if (!fn) throw new Error('Redis client does not expose XGROUP.');
      try {
        await fn('CREATE', this.stream, this.group, '0', 'MKSTREAM');
      } catch (error) {
        if (!/BUSYGROUP/i.test(error?.message || '')) throw error;
      }
      return true;
    })().catch((error) => {
      this._groupPromise = null;
      throw error;
    });
    return this._groupPromise;
  }

  async enqueue(payload, options = {}) {
    if (this.closed) {
      const error = new Error('Phone Redis queue is closed.');
      error.code = 'PHONE_QUEUE_CLOSED';
      throw error;
    }

    const now = Date.now();
    const job = {
      id: options.id || createId('phone_job'),
      payload: serializeForStore(payload),
      priority: Number(options.priority || 0),
      availableAt: numberValue(options.availableAt, now),
      createdAt: numberValue(options.createdAt, now),
      updatedAt: now,
      attempts: Math.max(0, numberValue(options.attempts, 0)),
      maxAttempts: Math.max(1, numberValue(options.maxAttempts, this.maxAttempts)),
      tenantId: options.tenantId || null,
      status: 'pending',
      lastError: options.lastError || null,
    };

    const result = await this._publish(job);
    this.stats.enqueued += 1;
    return { ...job, ...result };
  }

  async _publish(job) {
    if (job.availableAt > Date.now()) return this._schedule(job);

    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!xadd) throw new Error('Redis client does not expose XADD.');
    const streamId = await xadd(
      this.stream,
      'MAXLEN', '~', this.maxLength,
      '*',
      'job', JSON.stringify(job),
    );
    return { streamId: stringValue(streamId), delayed: false };
  }

  async _schedule(job) {
    const hset = method(this.client, 'hset', 'hSet');
    const zadd = method(this.client, 'zadd', 'zAdd');
    if (!hset || !zadd) throw new Error('Redis client must expose HSET and ZADD for delayed phone jobs.');

    const serialized = JSON.stringify(job);
    const pipeline = method(this.client, 'pipeline', 'multi');
    if (pipeline && pipeline.name !== 'bound multi') {
      try {
        await pipeline([
          ['HSET', this.payloadKey, job.id, serialized],
          ['ZADD', this.scheduleKey, job.availableAt, job.id],
        ]);
      } catch {
        await hset(this.payloadKey, job.id, serialized);
        await zadd(this.scheduleKey, job.availableAt, job.id);
      }
    } else {
      await hset(this.payloadKey, job.id, serialized);
      await zadd(this.scheduleKey, job.availableAt, job.id);
    }

    this.stats.delayed += 1;
    return { streamId: null, delayed: true };
  }

  async promoteDue(options = {}) {
    const now = numberValue(options.now, Date.now());
    const limit = Math.max(1, numberValue(options.limit, this.promoteBatchSize));

    if (this.atomicPromotion) {
      const promoted = await this._promoteWithScript(now, limit).catch((error) => {
        // Redis Cluster users must place all queue keys in the same hash slot. If
        // they do not, degrade to the concurrency-safe per-id fallback rather than
        // making the queue unavailable.
        if (!/CROSSSLOT|unknown command|unsupported|not expose/i.test(error?.message || '')) throw error;
        return null;
      });
      if (promoted) {
        this.stats.promoted += promoted.length;
        return promoted.length;
      }
    }

    const count = await this._promoteFallback(now, limit);
    this.stats.promoted += count;
    return count;
  }

  async _promoteWithScript(now, limit) {
    const evalFn = method(this.client, 'eval');
    if (evalFn) {
      const result = await evalFn(
        PROMOTE_DUE_SCRIPT,
        3,
        this.scheduleKey,
        this.payloadKey,
        this.stream,
        now,
        limit,
        this.maxLength,
      );
      return Array.isArray(result) ? result : [];
    }

    const send = method(this.client, 'sendCommand', 'command');
    if (!send) return null;
    const args = [
      'EVAL', PROMOTE_DUE_SCRIPT, 3,
      this.scheduleKey, this.payloadKey, this.stream,
      now, limit, this.maxLength,
    ];
    const result = await send(args);
    return Array.isArray(result) ? result : [];
  }

  async _promoteFallback(now, limit) {
    const range = method(this.client, 'zrangebyscore', 'zRangeByScore');
    const hget = method(this.client, 'hget', 'hGet');
    const hdel = method(this.client, 'hdel', 'hDel');
    const zrem = method(this.client, 'zrem', 'zRem');
    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!range || !hget || !hdel || !zrem || !xadd) {
      throw new Error('Redis client lacks delayed-queue promotion commands.');
    }

    let ids;
    try {
      ids = await range(this.scheduleKey, '-inf', now, 'LIMIT', 0, limit);
    } catch {
      ids = await range(this.scheduleKey, '-inf', now, { LIMIT: { offset: 0, count: limit } });
    }

    let promoted = 0;
    for (const value of ids || []) {
      const id = stringValue(value);
      const serialized = await hget(this.payloadKey, id);
      if (serialized == null) {
        await zrem(this.scheduleKey, id);
        continue;
      }

      // ZREM is the ownership claim. Only one promoter may move this job.
      const removed = numberValue(await zrem(this.scheduleKey, id));
      if (removed <= 0) continue;

      try {
        await xadd(this.stream, 'MAXLEN', '~', this.maxLength, '*', 'job', stringValue(serialized));
        await hdel(this.payloadKey, id);
        promoted += 1;
      } catch (error) {
        // Put the job back if publishing failed after the ownership claim.
        const zadd = method(this.client, 'zadd', 'zAdd');
        let parsed;
        try { parsed = JSON.parse(stringValue(serialized)); } catch { parsed = null; }
        await zadd?.(this.scheduleKey, parsed?.availableAt || now, id);
        throw error;
      }
    }
    return promoted;
  }

  async claim(options = {}) {
    if (this.closed) return [];
    await this.ensureGroup();

    const limit = Math.max(1, numberValue(options.limit, 1));
    const owner = options.owner || this.consumer;
    const leaseMs = Math.max(1_000, numberValue(options.leaseMs, this.leaseMs));
    await this.promoteDue({ limit: Math.max(limit, this.promoteBatchSize) });

    const jobs = [];
    const seen = new Set();

    const reclaimed = await this._reclaim(owner, leaseMs, limit);
    for (const job of reclaimed) {
      if (seen.has(job.streamId)) continue;
      seen.add(job.streamId);
      jobs.push(job);
    }

    if (jobs.length < limit) {
      const fresh = await this._read(owner, limit - jobs.length, options.blockMs);
      for (const job of fresh) {
        if (seen.has(job.streamId)) continue;
        seen.add(job.streamId);
        jobs.push(job);
      }
    }

    for (const job of jobs) this._claimed.set(job.streamId, job);
    this.stats.claimed += jobs.length;
    return jobs;
  }

  async reserve(options = {}) {
    return this.claim({
      ...options,
      owner: options.owner || options.workerId,
    });
  }

  async _reclaim(owner, leaseMs, limit) {
    const fn = method(this.client, 'xautoclaim', 'xAutoClaim');
    if (!fn) return [];
    try {
      const result = await fn(
        this.stream,
        this.group,
        owner,
        leaseMs,
        '0-0',
        'COUNT', limit,
      );
      const jobs = this._entriesToJobs(normalizeEntries(result));
      this.stats.reclaimed += jobs.length;
      return jobs;
    } catch (error) {
      // Redis < 6.2 or clients without XAUTOCLAIM support can still consume new
      // entries; the doctor command exposes the missing stale-lease capability.
      if (/unknown command|syntax|unsupported/i.test(error?.message || '')) return [];
      throw error;
    }
  }

  async _read(owner, limit, blockMs = this.blockMs) {
    const fn = method(this.client, 'xreadgroup', 'xReadGroup');
    if (!fn) throw new Error('Redis client does not expose XREADGROUP.');

    const args = ['GROUP', this.group, owner, 'COUNT', limit];
    const block = Math.max(0, numberValue(blockMs, this.blockMs));
    if (block > 0) args.push('BLOCK', block);
    args.push('STREAMS', this.stream, '>');

    const result = await fn(...args);
    return this._entriesToJobs(normalizeEntries(result));
  }

  _entriesToJobs(entries) {
    const jobs = [];
    for (const entry of entries) {
      const job = parseJob(entry);
      if (!job) {
        this.stats.malformed += 1;
        continue;
      }
      job.status = 'processing';
      jobs.push(job);
    }
    return jobs;
  }

  async ack(id) {
    const streamId = String(id);
    const xack = method(this.client, 'xack', 'xAck');
    if (!xack) return false;

    const acknowledged = numberValue(await xack(this.stream, this.group, streamId));
    if (acknowledged > 0 && this.deleteOnAck) {
      const xdel = method(this.client, 'xdel', 'xDel');
      await xdel?.(this.stream, streamId);
    }
    this._claimed.delete(streamId);
    this.stats.acknowledged += acknowledged;
    return acknowledged > 0;
  }

  async fail(id, error, options = {}) {
    const streamId = typeof id === 'object' ? String(id.streamId || id.id) : String(id);
    let job = options.job || (typeof id === 'object' ? id : null) || this._claimed.get(streamId) || null;
    if (!job) job = await this._loadJob(streamId);
    if (!job) {
      await this.ack(streamId);
      return null;
    }

    const attempts = Math.max(0, numberValue(job.attempts, 0)) + 1;
    const next = {
      ...job,
      streamId: undefined,
      status: 'pending',
      attempts,
      updatedAt: Date.now(),
      lastError: { ...safeError(error), at: Date.now() },
    };

    const maxAttempts = Math.max(1, numberValue(options.maxAttempts, job.maxAttempts || this.maxAttempts));
    if (options.deadLetter === true || attempts >= maxAttempts) {
      await this._deadLetter(streamId, next, error);
      await this.ack(streamId);
      this.stats.deadLettered += 1;
      return { deadLettered: true, job: next };
    }

    const retryAt = numberValue(
      options.retryAt ?? options.availableAt,
      Date.now() + Math.max(0, numberValue(options.delayMs, Math.min(60_000, 500 * (2 ** Math.max(0, attempts - 1))))),
    );
    next.availableAt = retryAt;

    // Publish the retry before acknowledging the original entry. This chooses
    // at-least-once delivery over silent loss if the process fails mid-transition.
    const published = await this._publish(next);
    await this.ack(streamId);
    this.stats.retried += 1;
    return { deadLettered: false, retryAt, job: { ...next, ...published } };
  }

  async _loadJob(streamId) {
    const xrange = method(this.client, 'xrange', 'xRange');
    if (!xrange) return null;
    let result;
    try { result = await xrange(this.stream, streamId, streamId, 'COUNT', 1); }
    catch { result = await xrange(this.stream, streamId, streamId, { COUNT: 1 }); }
    const entries = Array.isArray(result) && result.length && !Array.isArray(result[0]?.[1])
      ? normalizeEntries([[this.stream, result]])
      : normalizeEntries([[this.stream, result || []]]);
    return entries.length ? parseJob(entries[0]) : null;
  }

  async _deadLetter(streamId, job, error) {
    const xadd = method(this.client, 'xadd', 'xAdd');
    if (!xadd) throw new Error('Redis client does not expose XADD for dead-lettering.');
    await xadd(
      this.deadStream,
      'MAXLEN', '~', this.maxLength,
      '*',
      'sourceId', streamId,
      'job', JSON.stringify(job),
      'error', JSON.stringify({ ...safeError(error), at: Date.now() }),
      'failedAt', String(Date.now()),
    );
  }

  async heartbeat(id, owner = this.consumer, leaseMs = this.leaseMs) {
    const xclaim = method(this.client, 'xclaim', 'xClaim');
    if (!xclaim) return false;
    const result = await xclaim(this.stream, this.group, owner, 0, String(id), 'JUSTID');
    return Array.isArray(result) ? result.length > 0 : Boolean(result);
  }

  async failed(options = {}) {
    const xrange = method(this.client, 'xrange', 'xRange');
    if (!xrange) return [];
    const limit = Math.max(1, numberValue(options.limit, 100));
    let result;
    try { result = await xrange(this.deadStream, '-', '+', 'COUNT', limit); }
    catch { result = await xrange(this.deadStream, '-', '+', { COUNT: limit }); }
    const entries = normalizeEntries([[this.deadStream, result || []]]);
    return entries.map((entry) => {
      let job = null;
      let error = null;
      try { job = JSON.parse(stringValue(entry.fields.job || '{}')); } catch {}
      try { error = JSON.parse(stringValue(entry.fields.error || '{}')); } catch {}
      return { deadLetterId: entry.id, sourceId: entry.fields.sourceId ? stringValue(entry.fields.sourceId) : null, job, error };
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

    let job;
    try { job = JSON.parse(stringValue(entries[0].fields.job)); }
    catch { return null; }

    const next = {
      ...job,
      attempts: options.resetAttempts === false ? numberValue(job.attempts, 0) : 0,
      availableAt: numberValue(options.availableAt, Date.now()),
      updatedAt: Date.now(),
      status: 'pending',
      lastError: null,
    };
    const published = await this._publish(next);
    await xdel?.(this.deadStream, String(deadLetterId));
    return { ...next, ...published };
  }

  async size() {
    const xlen = method(this.client, 'xlen', 'xLen');
    const zcard = method(this.client, 'zcard', 'zCard');
    const [ready, delayed] = await Promise.all([
      xlen ? xlen(this.stream).catch?.(() => 0) ?? 0 : 0,
      zcard ? zcard(this.scheduleKey).catch?.(() => 0) ?? 0 : 0,
    ]);
    return numberValue(ready) + numberValue(delayed);
  }

  snapshot() {
    return {
      type: 'redis-stream',
      stream: this.stream,
      deadStream: this.deadStream,
      scheduleKey: this.scheduleKey,
      payloadKey: this.payloadKey,
      group: this.group,
      consumer: this.consumer,
      leaseMs: this.leaseMs,
      atomicPromotion: this.atomicPromotion,
      claimedLocally: this._claimed.size,
      stats: { ...this.stats },
    };
  }

  async close() {
    this.closed = true;
    this._claimed.clear();
  }
}

module.exports = { RedisStreamQueueStore };
