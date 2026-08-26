'use strict';

import { randomUUID } from 'node:crypto';
import { PaymentAbortError, QueueOverloadedError } from '../errors/PaymentError.mjs';
import { sleep } from '../support/stable.mjs';

/**
 * Durable at-least-once payment job queue backed by Redis Streams.
 * Business exactly-once behavior is supplied by PaymentManager idempotency.
 */
export class RedisStreamPaymentQueue {
  constructor(client, options = {}) {
    if (!client) throw new TypeError('RedisStreamPaymentQueue requires a Redis client.');
    this.client = client;
    this.stream = options.stream || 'rawnode:payment:jobs';
    this.deadLetterStream = options.deadLetterStream || `${this.stream}:dead`;
    this.group = options.group || 'rawnode-payment';
    this.consumer = options.consumer || `${process.pid}-${randomUUID()}`;
    this.maxLength = Math.max(100, Number(options.maxLength || 100_000));
    this.batchSize = Math.max(1, Number(options.batchSize || 25));
    this.blockMs = Math.max(0, Number(options.blockMs ?? 5_000));
    this.maxAttempts = Math.max(1, Number(options.maxAttempts || 5));
    this.retryBaseMs = Math.max(1, Number(options.retryBaseMs || 250));
    this.retryMaxMs = Math.max(this.retryBaseMs, Number(options.retryMaxMs || 30_000));
    this.visibilityTimeoutMs = Math.max(1_000, Number(options.visibilityTimeoutMs || 60_000));
    this.claimIntervalMs = Math.max(1_000, Number(options.claimIntervalMs || 15_000));
    this.recoverPending = options.recoverPending !== false;
    this.strictRecovery = options.strictRecovery === true;
    this.lastClaimAt = 0;
    this.recoverySupported = null;
    this.closed = false;
    this.workerPromise = null;
    this.stats = {
      enqueued: 0,
      read: 0,
      completed: 0,
      failed: 0,
      retried: 0,
      deadLettered: 0,
      acknowledged: 0,
      claimed: 0,
      malformed: 0,
    };
  }

  async ensureGroup() {
    try {
      await command(this.client, ['XGROUP', 'CREATE', this.stream, this.group, '0', 'MKSTREAM']);
      return true;
    } catch (error) {
      if (/BUSYGROUP/i.test(error?.message || '')) return true;
      throw error;
    }
  }

  enqueue(job, options = {}) {
    if (options.message !== undefined) return this.enqueueMessage(options.message, options);
    if (typeof job === 'object' && job !== null) return this.enqueueMessage(job, options);
    return Promise.reject(new QueueOverloadedError(
      'Durable Redis payment queues cannot serialize arbitrary callbacks; use enqueueMessage() or PaymentManager.queueOperation().',
      { code: 'PAYMENT_QUEUE_CALLBACK_NOT_DURABLE' },
    ));
  }

  async enqueueMessage(message, options = {}) {
    if (this.closed) throw new QueueOverloadedError('Payment Redis stream queue is closed.');
    if (options.signal?.aborted) throw options.signal.reason || new PaymentAbortError();
    const id = options.id || randomUUID();
    const now = Date.now();
    const availableAt = now + Math.max(0, Number(options.delayMs || 0));
    const expiresAt = Number(options.expiresAt || (options.ttlMs ? now + Number(options.ttlMs) : 0));
    const fields = [
      'id', String(id),
      'payload', JSON.stringify(message),
      'attempt', String(options.attempt || 0),
      'createdAt', String(options.createdAt || now),
      'availableAt', String(availableAt),
      'expiresAt', String(expiresAt || 0),
      'tenantId', String(options.tenantId || ''),
      'traceId', String(options.traceId || ''),
      'priority', String(options.priority || 0),
    ];
    const streamId = await command(this.client, ['XADD', this.stream, 'MAXLEN', '~', String(this.maxLength), '*', ...fields]);
    this.stats.enqueued++;
    return { id, streamId, stream: this.stream, persisted: true, availableAt, expiresAt };
  }

  async read(options = {}) {
    if (this.closed) return [];
    await this.ensureGroup();
    const count = Math.max(1, Number(options.count || this.batchSize));
    const consumer = options.consumer || this.consumer;
    const messages = [];

    if (this.recoverPending && this.recoverySupported !== false && Date.now() - this.lastClaimAt >= this.claimIntervalMs) {
      this.lastClaimAt = Date.now();
      try {
        messages.push(...await this.claimStale({ consumer, count }));
        this.recoverySupported = true;
      } catch (error) {
        if (/unknown command|syntax error|unsupported/i.test(error?.message || '')) {
          this.recoverySupported = false;
          if (this.strictRecovery) throw error;
        } else throw error;
      }
    }

    const remaining = count - messages.length;
    if (remaining > 0) {
      const result = await command(this.client, [
        'XREADGROUP', 'GROUP', this.group, consumer,
        'COUNT', String(remaining),
        'BLOCK', String(options.blockMs ?? this.blockMs),
        'STREAMS', this.stream, '>',
      ]);
      messages.push(...normalizeRead(result));
    }

    this.stats.read += messages.length;
    return messages;
  }

  async claimStale(options = {}) {
    const result = await command(this.client, [
      'XAUTOCLAIM',
      this.stream,
      this.group,
      options.consumer || this.consumer,
      String(options.visibilityTimeoutMs || this.visibilityTimeoutMs),
      options.startId || '0-0',
      'COUNT',
      String(options.count || this.batchSize),
    ]);
    const entries = Array.isArray(result) ? result[1] : result?.messages || result?.entries || [];
    const messages = normalizeEntries(entries);
    this.stats.claimed += messages.length;
    return messages;
  }

  async work(handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('Redis payment queue worker requires a handler.');
    if (this.workerPromise) throw new Error('Redis payment queue worker is already running.');
    this.closed = false;
    this.workerPromise = this.#workerLoop(handler, options).finally(() => { this.workerPromise = null; });
    return this.workerPromise;
  }

  async processBatch(handler, options = {}) {
    const messages = await this.read(options);
    const results = [];
    for (const message of messages) results.push(await this.#processMessage(message, handler, options));
    return results;
  }

  async ack(...ids) {
    const values = ids.flat().filter(Boolean);
    if (!values.length) return 0;
    const count = Number(await command(this.client, ['XACK', this.stream, this.group, ...values])) || 0;
    this.stats.acknowledged += count;
    return count;
  }

  async close(options = {}) {
    this.closed = true;
    if (options.wait !== false && this.workerPromise) await this.workerPromise;
  }

  snapshot() {
    return {
      driver: 'redis-stream',
      stream: this.stream,
      deadLetterStream: this.deadLetterStream,
      group: this.group,
      consumer: this.consumer,
      closed: this.closed,
      visibilityTimeoutMs: this.visibilityTimeoutMs,
      claimIntervalMs: this.claimIntervalMs,
      recoverPending: this.recoverPending,
      recoverySupported: this.recoverySupported,
      stats: { ...this.stats },
    };
  }

  async #workerLoop(handler, options) {
    await this.ensureGroup();
    while (!this.closed && !options.signal?.aborted) {
      const messages = await this.read(options);
      for (const message of messages) {
        if (this.closed || options.signal?.aborted) break;
        await this.#processMessage(message, handler, options);
      }
    }
    if (options.signal?.aborted && !this.closed) throw options.signal.reason || new PaymentAbortError();
  }

  async #processMessage(message, handler, options) {
    const fields = message.fields;
    const now = Date.now();
    const expiresAt = Number(fields.expiresAt || 0);
    if (expiresAt > 0 && expiresAt <= now) {
      await this.#deadLetter(message, new Error('Payment queue message expired.'));
      await this.ack(message.id);
      return { id: message.id, expired: true };
    }

    const availableAt = Number(fields.availableAt || 0);
    if (availableAt > now) await sleep(availableAt - now, options.signal);

    let payload;
    try { payload = JSON.parse(String(fields.payload || 'null')); }
    catch (error) {
      this.stats.malformed++;
      await this.#deadLetter(message, error);
      await this.ack(message.id);
      return { id: message.id, malformed: true };
    }

    try {
      const value = await handler(payload, {
        id: fields.id || message.id,
        streamId: message.id,
        attempt: Number(fields.attempt || 0),
        tenantId: fields.tenantId || null,
        traceId: fields.traceId || null,
        signal: options.signal,
      });
      await this.ack(message.id);
      this.stats.completed++;
      return { id: message.id, completed: true, value };
    } catch (error) {
      this.stats.failed++;
      const attempt = Number(fields.attempt || 0) + 1;
      if (attempt >= this.maxAttempts) {
        await this.#deadLetter(message, error, attempt);
        await this.ack(message.id);
        return { id: message.id, deadLettered: true, error };
      }
      const delayMs = Math.min(this.retryMaxMs, this.retryBaseMs * (2 ** Math.max(0, attempt - 1)));
      await this.enqueueMessage(payload, {
        id: fields.id || randomUUID(),
        attempt,
        delayMs,
        createdAt: fields.createdAt,
        expiresAt,
        tenantId: fields.tenantId,
        traceId: fields.traceId,
        priority: fields.priority,
      });
      await this.ack(message.id);
      this.stats.retried++;
      return { id: message.id, retried: true, attempt, delayMs, error };
    }
  }

  async #deadLetter(message, error, attempt = Number(message.fields?.attempt || 0) + 1) {
    await command(this.client, [
      'XADD', this.deadLetterStream, 'MAXLEN', '~', String(this.maxLength), '*',
      'sourceId', String(message.id || ''),
      'jobId', String(message.fields?.id || ''),
      'payload', String(message.fields?.payload || ''),
      'attempt', String(attempt),
      'errorCode', String(error?.code || ''),
      'error', String(error?.message || error || ''),
      'failedAt', String(Date.now()),
    ]);
    this.stats.deadLettered++;
  }
}

async function command(client, args) {
  if (typeof client?.sendCommand === 'function') return client.sendCommand(args);
  if (typeof client?.command === 'function') return client.command(args);
  if (typeof client?.call === 'function') return client.call(...args);
  const method = String(args[0]).toLowerCase();
  if (typeof client?.[method] === 'function') return client[method](...args.slice(1));
  const camel = method.replace(/_([a-z])/g, (_, char) => char.toUpperCase());
  if (typeof client?.[camel] === 'function') return client[camel](...args.slice(1));
  throw new TypeError(`Redis client does not expose command [${args[0]}].`);
}

function normalizeEntries(entries) {
  const output = [];
  for (const entry of entries || []) {
    const id = Array.isArray(entry) ? entry[0] : entry?.id;
    const raw = Array.isArray(entry) ? entry[1] : entry?.message || entry?.fields || {};
    const fields = {};
    if (Array.isArray(raw)) {
      for (let index = 0; index < raw.length; index += 2) fields[String(raw[index])] = raw[index + 1];
    } else Object.assign(fields, raw || {});
    if (id != null) output.push({ id: String(id), fields });
  }
  return output;
}

function normalizeRead(result) {
  if (!Array.isArray(result)) return [];
  const output = [];
  for (const stream of result) {
    const entries = Array.isArray(stream) ? stream[1] : stream?.messages || stream?.entries || [];
    for (const entry of entries || []) {
      const id = Array.isArray(entry) ? entry[0] : entry?.id;
      const raw = Array.isArray(entry) ? entry[1] : entry?.message || entry?.fields || {};
      const fields = {};
      if (Array.isArray(raw)) {
        for (let index = 0; index < raw.length; index += 2) fields[String(raw[index])] = raw[index + 1];
      } else Object.assign(fields, raw || {});
      output.push({ id: String(id), fields });
    }
  }
  return output;
}

export default RedisStreamPaymentQueue;
