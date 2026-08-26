'use strict';
import { EventEmitter } from 'node:events';
import { createClusterEnvelope, validateClusterEnvelope } from './ClusterEnvelope.js';
import { TcpClusterError, TcpStateError } from '../errors/TcpError.js';

export class RedisPubSubTransport extends EventEmitter {
  constructor(client, options = {}) {
    super();
    if (!client) throw new TypeError('Redis client required');
    this.client = client;
    this.channel = options.channel || 'rawnode:tcp:cluster';
    this.namespace = options.namespace || 'default';
    this.maxBytes = Number(options.maxBytes) || 1024 * 1024;
    this.subscription = null;
    this.state = 'idle';
    this._startPromise = null;
    this._closePromise = null;
    this.stats = { published: 0, received: 0, rejected: 0, parseErrors: 0, publishErrors: 0 };
  }

  start() {
    if (this.state === 'started') return Promise.resolve(this);
    if (this._startPromise) return this._startPromise;
    if (this.state === 'closed') return Promise.reject(new TcpStateError('Redis Pub/Sub transport is closed', { code: 'TCP_CLUSTER_TRANSPORT_CLOSED' }));
    this.state = 'starting';
    this._startPromise = (async () => {
      const handler = (message) => this._receive(message);
      const result = await this.client.subscribe(this.channel, handler, { serial: true });
      this.subscription = result || { unsubscribe: () => this.client.unsubscribe?.(this.channel, handler) };
      await this.subscription?.ready?.();
      this.state = 'started';
      this.emit('started', this.snapshot());
      return this;
    })().catch((error) => { this.state = 'failed'; this._startPromise = null; throw error; });
    return this._startPromise;
  }

  _receive(message) {
    try {
      const bytes = Buffer.isBuffer(message) || message instanceof Uint8Array ? message.byteLength : Buffer.byteLength(String(message));
      if (bytes > this.maxBytes) {
        this.stats.rejected++;
        this.emit('rejected', { reason: 'MAX_BYTES', bytes, maxBytes: this.maxBytes });
        return false;
      }
      const envelope = typeof message === 'string' ? JSON.parse(message) : JSON.parse(Buffer.from(message).toString('utf8'));
      if (!validateClusterEnvelope(envelope, { namespace: this.namespace })) { this.stats.rejected++; return false; }
      this.stats.received++;
      this.emit(envelope.type, envelope.payload, envelope);
      this.emit('message', envelope);
      return true;
    } catch (error) {
      this.stats.parseErrors++;
      this._emitError(error);
      return false;
    }
  }

  async publish(type, payload, options = {}) {
    if (this.state === 'closed') throw new TcpStateError('Redis Pub/Sub transport is closed', { code: 'TCP_CLUSTER_TRANSPORT_CLOSED' });
    const envelope = createClusterEnvelope(type, payload, { ...options, namespace: this.namespace, maxBytes: this.maxBytes });
    try {
      const result = await this.client.publish(this.channel, JSON.stringify(envelope));
      this.stats.published++;
      return result;
    } catch (error) {
      this.stats.publishErrors++;
      this._emitError(error);
      throw error;
    }
  }

  _emitError(error) { if (this.listenerCount('error') > 0) this.emit('error', error); else this.emit('transportError', error); }
  snapshot() { return { state: this.state, channel: this.channel, namespace: this.namespace, maxBytes: this.maxBytes, stats: { ...this.stats } }; }

  close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      this.state = 'closing';
      try { await this.subscription?.unsubscribe?.(); } catch {}
      this.subscription = null;
      this.state = 'closed';
      this.removeAllListeners();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
export default RedisPubSubTransport;
