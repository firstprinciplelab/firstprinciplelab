'use strict';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createClusterEnvelope, validateClusterEnvelope } from './ClusterEnvelope.js';
import { TcpClusterError, TcpStateError } from '../errors/TcpError.js';

function method(client, ...names) { for (const name of names) if (typeof client?.[name] === 'function') return client[name].bind(client); return null; }
function sleep(ms, unrefTimers = false) { return new Promise((resolve) => { const timer = setTimeout(resolve, ms); if (unrefTimers) timer.unref?.(); }); }

export class RedisStreamTransport extends EventEmitter {
  constructor(client, options = {}) {
    super();
    if (!client) throw new TypeError('Redis client required');
    this.client = client;
    this.stream = options.stream || 'rawnode:tcp:durable';
    this.deadLetterStream = options.deadLetterStream || `${this.stream}:dead`;
    this.group = options.group || 'rawnode-tcp';
    this.consumer = options.consumer || `${process.pid}-${randomUUID()}`;
    this.namespace = options.namespace || 'default';
    this.maxLength = Math.max(100, Number(options.maxLength) || 100_000);
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 1024 * 1024);
    this.maxAttempts = Math.max(1, Number(options.maxAttempts) || 5);
    this.blockMs = Math.max(0, Number(options.blockMs) || 5000);
    this.batchSize = Math.max(1, Number(options.batchSize) || 100);
    this.pollErrorDelayMs = Math.max(10, Number(options.pollErrorDelayMs) || 250);
    this.unrefTimers = options.unrefTimers === true;
    this.autoConsume = options.autoConsume === true;
    this.handler = typeof options.handler === 'function' ? options.handler : null;
    this.state = 'idle';
    this._controller = null;
    this._loopPromise = null;
    this._closePromise = null;
    this.stats = { published: 0, read: 0, acked: 0, retried: 0, deadLettered: 0, expired: 0, invalid: 0, errors: 0 };
  }

  async ensureGroup() {
    const fn = method(this.client, 'xgroup', 'xGroup');
    if (!fn) return false;
    try { await fn('CREATE', this.stream, this.group, '0', 'MKSTREAM'); return true; }
    catch (error) { if (/BUSYGROUP/i.test(error?.message || '')) return true; throw error; }
  }

  async publish(type, payload, options = {}) {
    if (this.state === 'closed') throw new TcpStateError('Redis Stream transport is closed', { code: 'TCP_CLUSTER_TRANSPORT_CLOSED' });
    const fn = method(this.client, 'xadd', 'xAdd');
    if (!fn) throw new TcpClusterError('Redis client does not expose XADD', { code: 'TCP_CLUSTER_REDIS_XADD_MISSING' });
    const envelope = createClusterEnvelope(type, payload, { ...options, namespace: this.namespace, maxBytes: this.maxBytes });
    const id = await fn(this.stream, 'MAXLEN', '~', this.maxLength, '*', 'id', envelope.id, 'envelope', JSON.stringify(envelope), 'attempt', String(options.attempt || 0), 'createdAt', String(envelope.createdAt));
    this.stats.published++;
    return { id, persisted: true, stream: this.stream, envelopeId: envelope.id };
  }

  async read(options = {}) {
    const fn = method(this.client, 'xreadgroup', 'xReadGroup');
    if (!fn) throw new TcpClusterError('Redis client does not expose XREADGROUP', { code: 'TCP_CLUSTER_REDIS_XREADGROUP_MISSING' });
    const result = await fn('GROUP', this.group, this.consumer, 'COUNT', options.count || this.batchSize, 'BLOCK', options.blockMs ?? this.blockMs, 'STREAMS', this.stream, options.id || '>');
    const messages = this._normalize(result);
    this.stats.read += messages.length;
    return messages;
  }

  async ack(...ids) {
    const values = ids.flat().filter(Boolean);
    if (!values.length) return 0;
    const fn = method(this.client, 'xack', 'xAck');
    if (!fn) return 0;
    const count = Number(await fn(this.stream, this.group, ...values)) || 0;
    this.stats.acked += count;
    return count;
  }

  async fail(message, error) {
    const attempt = Number(message?.fields?.attempt || 0) + 1;
    if (attempt >= this.maxAttempts) {
      await this.deadLetter(message, error);
      await this.ack(message.id);
      return { deadLettered: true, attempt };
    }
    this.stats.retried++;
    return { retry: true, attempt };
  }

  async deadLetter(message, error) {
    const fn = method(this.client, 'xadd', 'xAdd');
    if (!fn) return false;
    await fn(this.deadLetterStream, 'MAXLEN', '~', this.maxLength, '*', 'sourceId', String(message?.id || ''), 'envelope', String(message?.fields?.envelope || ''), 'error', String(error?.message || error || ''), 'failedAt', String(Date.now()));
    this.stats.deadLettered++;
    return true;
  }

  start(options = {}) {
    if (this.state === 'started') return Promise.resolve(this);
    if (this.state === 'closed') return Promise.reject(new TcpStateError('Redis Stream transport is closed', { code: 'TCP_CLUSTER_TRANSPORT_CLOSED' }));
    const handler = options.handler || this.handler;
    const consume = options.consume ?? this.autoConsume ?? !!handler;
    this.state = 'starting';
    return this.ensureGroup().then(() => {
      this.state = 'started';
      if (consume) this._startLoop(handler);
      this.emit('started', this.snapshot());
      return this;
    });
  }

  consume(handler, options = {}) {
    if (typeof handler !== 'function') throw new TypeError('Redis Stream consumer handler must be a function');
    this.handler = handler;
    this.autoConsume = true;
    return this.start({ ...options, handler, consume: true });
  }

  _startLoop(handler) {
    if (this._loopPromise) return this._loopPromise;
    this._controller = new AbortController();
    const signal = this._controller.signal;
    this._loopPromise = (async () => {
      while (!signal.aborted && this.state !== 'closed') {
        try {
          const messages = await this.read();
          for (const message of messages) {
            if (signal.aborted) break;
            await this._process(message, handler);
          }
        } catch (error) {
          if (signal.aborted) break;
          this.stats.errors++;
          this._emitError(error);
          await sleep(this.pollErrorDelayMs, this.unrefTimers);
        }
      }
    })().finally(() => { this._loopPromise = null; });
    return this._loopPromise;
  }

  async _process(message, handler) {
    let envelope;
    try { envelope = JSON.parse(String(message.fields.envelope || '')); }
    catch (error) { this.stats.invalid++; await this.deadLetter(message, error); await this.ack(message.id); return; }
    if (!validateClusterEnvelope(envelope, { namespace: this.namespace })) {
      if (envelope?.expiresAt && envelope.expiresAt <= Date.now()) this.stats.expired++;
      else this.stats.invalid++;
      await this.ack(message.id);
      return;
    }
    try {
      if (handler) await handler(envelope.payload, envelope, message);
      this.emit(envelope.type, envelope.payload, envelope, message);
      this.emit('message', envelope, message);
      await this.ack(message.id);
    } catch (error) {
      const result = await this.fail(message, error);
      this._emitError(error);
      return result;
    }
  }

  _normalize(result) {
    if (!Array.isArray(result)) return [];
    const output = [];
    for (const stream of result) {
      const entries = Array.isArray(stream) ? stream[1] : stream?.messages || [];
      for (const entry of entries || []) {
        const id = Array.isArray(entry) ? entry[0] : entry.id;
        const raw = Array.isArray(entry) ? entry[1] : entry.message || entry.fields;
        const fields = {};
        if (Array.isArray(raw)) for (let index = 0; index < raw.length; index += 2) fields[String(raw[index])] = raw[index + 1];
        else Object.assign(fields, raw || {});
        output.push({ id, fields });
      }
    }
    return output;
  }

  _emitError(error) { if (this.listenerCount('error') > 0) this.emit('error', error); else this.emit('transportError', error); }
  snapshot() { return { state: this.state, stream: this.stream, deadLetterStream: this.deadLetterStream, group: this.group, consumer: this.consumer, namespace: this.namespace, stats: { ...this.stats } }; }

  close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      this.state = 'closing';
      this._controller?.abort(new Error('TCP_CLUSTER_STREAM_CLOSED'));
      // A blocking XREADGROUP may finish at its configured block deadline. Do not
      // create a detached timer or destroy a client owned by the application.
      if (this._loopPromise) await this._loopPromise.catch(() => {});
      this.state = 'closed';
      this.removeAllListeners();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
export default RedisStreamTransport;
