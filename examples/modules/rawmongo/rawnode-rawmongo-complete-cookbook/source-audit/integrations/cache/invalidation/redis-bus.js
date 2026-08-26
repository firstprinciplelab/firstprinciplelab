'use strict';

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createClient } from '#redis';
import { RedisCacheInvalidationJournal } from './redis-journal.js';
import { CacheClosedError, CacheQueueOverflowError } from '../errors.js';

function parseJson(value) {
  try { return JSON.parse(Buffer.isBuffer(value) ? value.toString('utf8') : String(value)); }
  catch { return null; }
}
function bytes(value) { return Buffer.isBuffer(value) ? value.length : Buffer.byteLength(String(value)); }
function safeEmit(emitter, event, payload) {
  if (event === 'error' && emitter.listenerCount('error') === 0) emitter.emit('busError', payload);
  else emitter.emit(event, payload);
}

/** Versioned, bounded, ownership-aware Redis invalidation transport. */
export class RedisCacheInvalidationBus extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.channel = options.channel || 'rawnode:cache:invalidate';
    this.nodeId = options.nodeId || process.env.NODE_ID || randomUUID();
    this.namespace = options.namespace || `${process.env.APP_NAME || 'rawnode'}:${process.env.APP_ENV || process.env.NODE_ENV || 'production'}`;
    this.redisOptions = options.redis || options.redisOptions || null;
    this.publisher = options.publisher || null;
    this.subscriber = options.subscriber || null;
    this.ownsPublisher = !options.publisher;
    this.ownsSubscriber = !options.subscriber;
    this.maxBytes = Math.max(1_024, Number(options.maxBytes) || 256 * 1024);
    this.messageTtlMs = Math.max(1_000, Number(options.messageTtlMs) || 5 * 60_000);
    this.maxHandlers = Math.max(1, Number(options.maxHandlers) || 1_000);
    this.maxPendingMessages = Math.max(1, Number(options.maxPendingMessages) || 10_000);
    this.clock = options.clock && typeof options.clock.now === 'function' ? options.clock : Date;
    this.handlers = new Set();
    this.logger = options.logger || null;
    this.state = 'idle';
    this.started = false;
    this._startPromise = null;
    this._stopPromise = null;
    this._subscription = null;
    this._receiveChain = Promise.resolve();
    this._pendingMessages = 0;
    this._handleMessage = (payload) => {
      if (this._pendingMessages >= this.maxPendingMessages) {
        this.stats.rejected++;
        safeEmit(this, 'rejected', { reason: 'pending_messages', maximum: this.maxPendingMessages });
        return;
      }
      this._pendingMessages++;
      this._receiveChain = this._receiveChain
        .then(() => this._receive(payload))
        .catch((error) => safeEmit(this, 'error', error))
        .finally(() => { this._pendingMessages = Math.max(0, this._pendingMessages - 1); });
    };
    this._sequence = 0;
    this._seen = new Map();
    this._seenMax = Math.max(100, Number(options.seenMax) || 10_000);
    this.journal = options.journal?.enabled
      ? new RedisCacheInvalidationJournal(options.journal.redis || this.publisher || this.redisOptions, options.journal)
      : (options.journal instanceof RedisCacheInvalidationJournal ? options.journal : null);
    this.stats = { published: 0, received: 0, ignoredSelf: 0, expired: 0, invalid: 0, duplicate: 0, rejected: 0, handlerErrors: 0, publishErrors: 0, starts: 0, stops: 0 };
  }

  onMessage(handler) {
    if (typeof handler !== 'function') return () => {};
    if (this.handlers.size >= this.maxHandlers) throw new CacheQueueOverflowError(`Invalidation handlers exceed maxHandlers [${this.maxHandlers}].`);
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  start() {
    if (this.state === 'started') return Promise.resolve(this);
    if (this._startPromise) return this._startPromise;
    if (this.state === 'stopping' || this.state === 'stopped') return Promise.reject(new CacheClosedError('invalidation.start'));
    this.state = 'starting';
    this._startPromise = (async () => {
      if (!this.publisher) { this.publisher = createClient(this.redisOptions || {}); this.ownsPublisher = true; }
      if (!this.subscriber) { this.subscriber = createClient(this.redisOptions || {}); this.ownsSubscriber = true; }
      if (this.journal && !(this.journal.redis?.sendCommand || this.journal.redis?.xadd)) this.journal.redis = this.publisher;
      await this._subscribe();
      this.state = 'started';
      this.started = true;
      this.stats.starts++;
      this.emit('started', this.snapshot());
      return this;
    })().catch(async (error) => {
      this.state = 'failed';
      this.started = false;
      this._startPromise = null;
      if (this.ownsSubscriber) { try { await this.subscriber?.quit?.(); } catch {} }
      if (this.ownsPublisher && this.publisher !== this.subscriber) { try { await this.publisher?.quit?.(); } catch {} }
      if (this.ownsSubscriber) this.subscriber = null;
      if (this.ownsPublisher) this.publisher = null;
      safeEmit(this, 'error', error);
      throw error;
    });
    return this._startPromise;
  }

  async _subscribe() {
    if (typeof this.subscriber.subscribe === 'function') {
      const result = await this.subscriber.subscribe(this.channel, this._handleMessage, { serial: true });
      this._subscription = result || null;
      await this._subscription?.ready?.();
      return;
    }
    if (this.subscriber.pubsub && typeof this.subscriber.pubsub.subscribe === 'function') {
      const result = await this.subscriber.pubsub.subscribe(this.channel, this._handleMessage);
      this._subscription = result || null;
      await this._subscription?.ready?.();
      return;
    }
    if (typeof this.subscriber.on === 'function' && typeof this.subscriber.sendCommand === 'function') {
      this._rawListener = (channel, payload) => { if (String(channel) === this.channel) this._handleMessage(payload); };
      this.subscriber.on('message', this._rawListener);
      await this.subscriber.sendCommand(['SUBSCRIBE', this.channel]);
      return;
    }
    throw new TypeError('Redis subscriber does not expose a supported subscribe API.');
  }

  async _receive(payload) {
    if (bytes(payload) > this.maxBytes) { this.stats.rejected++; this.emit('rejected', { reason: 'max_bytes' }); return false; }
    const message = parseJson(payload);
    if (!this._validate(message)) { this.stats.invalid++; return false; }
    if (message.nodeId === this.nodeId) { this.stats.ignoredSelf++; return false; }
    if (message.expiresAt && message.expiresAt <= this._now()) { this.stats.expired++; return false; }
    if (this._seen.has(message.id)) { this.stats.duplicate++; return false; }
    this._remember(message.id, message.expiresAt || this._now() + this.messageTtlMs);
    this.stats.received++;
    try { this.emit('message', message); }
    catch (error) {
      this.stats.handlerErrors++;
      safeEmit(this, 'handlerError', { error, message, source: 'event-listener' });
    }

    const tasks = [];
    for (const handler of this.handlers) {
      tasks.push(Promise.resolve().then(() => handler(message)).catch((error) => {
        this.stats.handlerErrors++;
        this.logger?.warn?.('[CacheInvalidationBus] handler failed', error);
        safeEmit(this, 'handlerError', { error, message });
      }));
    }
    await Promise.allSettled(tasks);
    return true;
  }

  _validate(message) {
    return !!message
      && message.schemaVersion === 1
      && typeof message.id === 'string'
      && typeof message.type === 'string'
      && message.namespace === this.namespace
      && typeof message.createdAt === 'number';
  }

  _remember(id, expiresAt) {
    this._seen.delete(id);
    this._seen.set(id, expiresAt);
    const now = this._now();
    for (const [key, expiry] of this._seen) {
      if (expiry > now && this._seen.size <= this._seenMax) break;
      this._seen.delete(key);
    }
  }

  async publish(type, payload = {}, options = {}) {
    if (this.state === 'stopped' || this.state === 'stopping') throw new CacheClosedError('invalidation.publish');
    if (!this.publisher) { this.publisher = createClient(this.redisOptions || {}); this.ownsPublisher = true; }
    const createdAt = this._now();
    const envelope = {
      ...payload,
      schemaVersion: 1,
      id: options.id || randomUUID(),
      sequence: ++this._sequence,
      namespace: this.namespace,
      type: String(type),
      nodeId: this.nodeId,
      createdAt,
      expiresAt: options.expiresAt || createdAt + this.messageTtlMs,
    };
    const text = JSON.stringify(envelope);
    const length = Buffer.byteLength(text);
    if (length > this.maxBytes) {
      this.stats.rejected++;
      throw new CacheQueueOverflowError(`Invalidation envelope exceeds maxBytes [${length} > ${this.maxBytes}].`, { details: { length, maxBytes: this.maxBytes } });
    }
    try {
      if (this.journal) await this.journal.append(envelope);
      const result = typeof this.publisher.publish === 'function'
        ? await this.publisher.publish(this.channel, text)
        : await this.publisher.sendCommand(['PUBLISH', this.channel, text]);
      this.stats.published++;
      this.emit('published', envelope);
      return result;
    } catch (error) {
      this.stats.publishErrors++;
      safeEmit(this, 'error', error);
      throw error;
    }
  }

  async replay(options = {}) {
    if (!this.journal) return [];
    const entries = await this.journal.replay(options);
    for (const entry of entries) await this._receive(JSON.stringify(entry.envelope));
    return entries;
  }

  stop() {
    if (this._stopPromise) return this._stopPromise;
    this._stopPromise = (async () => {
      this.state = 'stopping';
      try { await this._receiveChain; } catch {}
      try { await this._subscription?.unsubscribe?.(); } catch {}
      try { if (this._rawListener) this.subscriber?.off?.('message', this._rawListener); } catch {}
      try { await this.subscriber?.sendCommand?.(['UNSUBSCRIBE', this.channel]); } catch {}
      if (this.ownsSubscriber) { try { await this.subscriber?.quit?.(); } catch {} }
      if (this.ownsPublisher && this.publisher !== this.subscriber) { try { await this.publisher?.quit?.(); } catch {} }
      this._subscription = null;
      this._rawListener = null;
      this.subscriber = null;
      this.publisher = null;
      this.started = false;
      this.state = 'stopped';
      this.stats.stops++;
      this.handlers.clear();
      this._seen.clear();
      this.emit('stopped', this.snapshot());
      return this;
    })();
    return this._stopPromise;
  }

  snapshot() {
    return {
      state: this.state,
      channel: this.channel,
      namespace: this.namespace,
      nodeId: this.nodeId,
      maxBytes: this.maxBytes,
      handlers: this.handlers.size,
      pendingMessages: this._pendingMessages,
      maxPendingMessages: this.maxPendingMessages,
      ownsPublisher: this.ownsPublisher,
      ownsSubscriber: this.ownsSubscriber,
      journal: this.journal?.snapshot?.() || null,
      stats: { ...this.stats },
    };
  }

  async [Symbol.asyncDispose]() { await this.stop(); }

  _now() { return Number(this.clock.now()); }
}

export default RedisCacheInvalidationBus;
