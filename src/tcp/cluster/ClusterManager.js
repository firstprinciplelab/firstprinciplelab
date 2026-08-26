'use strict';
import { EventEmitter } from 'node:events';
import { TcpClusterError, TcpStateError } from '../errors/TcpError.js';

export class ClusterManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.transports = new Map();
    this._subscriptions = new Map();
    this.seen = new Map();
    this.maxSeen = Math.max(100, Number(options.maxSeen) || 10_000);
    this.seenTtlMs = Math.max(1000, Number(options.seenTtlMs) || 60_000);
    this.state = 'idle';
    this._startPromise = null;
    this._closePromise = null;
  }

  add(name, transport, options = {}) {
    if (!transport) throw new TypeError('Cluster transport is required');
    const key = String(name);
    if (this.state === 'closed') throw new TcpStateError('ClusterManager is closed', { code: 'TCP_CLUSTER_MANAGER_CLOSED' });
    if (this.transports.has(key) && options.replace !== true) throw new TcpClusterError(`Cluster transport already exists: ${key}`, { code: 'TCP_CLUSTER_TRANSPORT_DUPLICATE' });
    this.remove(key);
    const handler = (envelope) => this._receive(envelope);
    transport.on?.('message', handler);
    this._subscriptions.set(key, () => transport.off?.('message', handler));
    this.transports.set(key, transport);
    return this;
  }

  remove(name) {
    const key = String(name);
    this._subscriptions.get(key)?.();
    this._subscriptions.delete(key);
    return this.transports.delete(key);
  }

  start() {
    if (this.state === 'started') return Promise.resolve(this);
    if (this._startPromise) return this._startPromise;
    if (this.state === 'closed') return Promise.reject(new TcpStateError('ClusterManager is closed', { code: 'TCP_CLUSTER_MANAGER_CLOSED' }));
    this.state = 'starting';
    this._startPromise = Promise.all(Array.from(this.transports.values(), (transport) => transport.start?.())).then(() => {
      this.state = 'started';
      this.emit('started', this.snapshot());
      return this;
    }, (error) => {
      this.state = 'failed';
      this._startPromise = null;
      throw error;
    });
    return this._startPromise;
  }

  async publish(type, payload, options = {}) {
    if (this.state === 'closed') throw new TcpStateError('ClusterManager is closed', { code: 'TCP_CLUSTER_MANAGER_CLOSED' });
    const results = await Promise.allSettled(Array.from(this.transports, async ([name, transport]) => {
      const accepted = await transport.publish(type, payload, options);
      if (accepted === false && options.requireAdmission === true) throw new TcpClusterError(`Cluster transport ${name} rejected the message`, { code: 'TCP_CLUSTER_NOT_ADMITTED', meta: { transport: name } });
      return [name, accepted];
    }));
    this.emit('published', { type, results });
    return results;
  }

  _receive(envelope) {
    if (!envelope?.id || this._seen(envelope.id)) return false;
    this.emit(envelope.type, envelope.payload, envelope);
    this.emit('message', envelope);
    return true;
  }

  _seen(id) {
    const now = Date.now();
    if (this.seen.has(id)) return true;
    this.seen.set(id, now);
    for (const [key, timestamp] of this.seen) {
      if (now - timestamp > this.seenTtlMs || this.seen.size > this.maxSeen) this.seen.delete(key);
      else break;
    }
    return false;
  }

  snapshot() { return { state: this.state, transports: Array.from(this.transports.keys()), dedupeEntries: this.seen.size, maxSeen: this.maxSeen, seenTtlMs: this.seenTtlMs }; }

  close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      this.state = 'closing';
      for (const dispose of this._subscriptions.values()) dispose?.();
      this._subscriptions.clear();
      await Promise.allSettled(Array.from(this.transports.values(), (transport) => transport.close?.()));
      this.transports.clear();
      this.seen.clear();
      this.state = 'closed';
      this.removeAllListeners();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
export default ClusterManager;
