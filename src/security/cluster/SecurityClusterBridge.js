'use strict';

import { EventEmitter } from 'node:events';
import { SecurityClusterError } from '../support/errors.js';
import { hmacSha256, randomId, redact, safeEqual, stableStringify } from '../support/safe.js';

const TYPE_RE = /^[a-z][a-z0-9._:-]{0,127}$/i;
const RESERVED_TYPES = new Set(['error', 'newlistener', 'removelistener', 'started', 'stopped', 'degraded', 'closed', 'rejected', 'transporterror']);

export class SecurityClusterBridge extends EventEmitter {
  constructor(options = {}) {
    super();
    this.enabled = options.enabled === true;
    this.client = options.client || null;
    this.events = options.events || null;
    this.channel = options.channel || 'rawnode:security:control';
    this.namespace = options.namespace || 'default';
    this.key = options.key || null;
    this.signed = options.signed !== false;
    this.failClosed = options.failClosed === true;
    this.maxBytes = Math.max(1024, Number(options.maxBytes) || 256 * 1024);
    this.clockSkewMs = Math.max(1_000, Number(options.clockSkewMs) || 30_000);
    this.nonceTtlMs = Math.max(this.clockSkewMs, Number(options.nonceTtlMs) || 120_000);
    this.maxNonces = Math.max(1, Number(options.maxNonces) || 100_000);
    this.nodeId = options.nodeId || `${process.pid}-${randomId('node')}`;
    this.subscription = null;
    this.state = this.enabled ? 'idle' : 'disabled';
    this.nonces = new Map();
    this.stats = {
      published: 0,
      received: 0,
      rejected: 0,
      replays: 0,
      invalidSignatures: 0,
      errors: 0,
      degradedPublishes: 0,
    };
  }

  async start() {
    if (!this.enabled || this.state === 'disabled' || this.state === 'started' || this.state === 'degraded') return this;
    if (this.state === 'closed') throw new SecurityClusterError('Security cluster bridge is closed.', { code: 'SECURITY_CLUSTER_CLOSED' });
    if (this.signed && !this.key) {
      throw new SecurityClusterError('Signed security cluster bridge requires a key.', { code: 'SECURITY_CLUSTER_KEY_REQUIRED' });
    }

    this.state = 'starting';
    try {
      if (this.client?.subscribe) {
        const handler = (message) => void this.receive(message).catch((error) => this._error(error));
        const result = await this.client.subscribe(this.channel, handler, { serial: true });
        this.subscription = result || { unsubscribe: () => this.client.unsubscribe?.(this.channel, handler) };
        await this.subscription?.ready?.();
      } else if (this.events?.on) {
        const handler = (message) => void this.receive(message).catch((error) => this._error(error));
        this.events.on(this.channel, handler);
        this.subscription = {
          unsubscribe: () => this.events.off?.(this.channel, handler) || this.events.removeListener?.(this.channel, handler),
        };
      } else if (this.failClosed) {
        throw new SecurityClusterError('Security cluster bridge requires Redis Pub/Sub or an event transport.', {
          code: 'SECURITY_CLUSTER_TRANSPORT_REQUIRED',
        });
      } else {
        this.state = 'degraded';
        this.emit('degraded', this.snapshot());
        return this;
      }

      this.state = 'started';
      this.emit('started', this.snapshot());
      return this;
    } catch (error) {
      this.state = 'failed';
      this._error(error);
      throw error;
    }
  }

  envelope(type, payload, options = {}) {
    const normalizedType = normalizeType(type);
    const body = {
      schemaVersion: 1,
      id: options.id || randomId('control'),
      namespace: this.namespace,
      type: normalizedType,
      source: this.nodeId,
      createdAt: Number(options.createdAt) || Date.now(),
      nonce: options.nonce || randomId('nonce'),
      payload: redact(payload),
    };
    const signature = this.signed ? hmacSha256(this.key, stableStringify(body), 'base64url') : null;
    return Object.freeze({ ...body, signature });
  }

  async publish(type, payload, options = {}) {
    if (!this.enabled) return { published: false, disabled: true };
    normalizeType(type);
    if (this.state !== 'started' && this.state !== 'degraded') await this.start();
    if (this.state !== 'started') {
      this.stats.degradedPublishes++;
      const error = new SecurityClusterError('Security cluster transport is unavailable.', {
        code: 'SECURITY_CLUSTER_TRANSPORT_UNAVAILABLE',
      });
      if (this.failClosed) throw error;
      return { published: false, degraded: true, error: error.message };
    }

    const envelope = this.envelope(type, payload, options);
    const serialized = JSON.stringify(envelope);
    if (typeof serialized !== 'string') return this.reject('invalid-json');
    const bytes = Buffer.byteLength(serialized);
    if (bytes > this.maxBytes) {
      throw new SecurityClusterError(`Security cluster envelope exceeds ${this.maxBytes} bytes.`, {
        code: 'SECURITY_CLUSTER_MESSAGE_TOO_LARGE',
        details: { bytes, maxBytes: this.maxBytes },
      });
    }

    try {
      if (this.client?.publish) await this.client.publish(this.channel, serialized);
      else if (this.events?.dispatch) await this.events.dispatch(this.channel, serialized);
      else if (this.events?.emit) this.events.emit(this.channel, serialized);
      else throw new SecurityClusterError('Security cluster transport is unavailable.', { code: 'SECURITY_CLUSTER_TRANSPORT_UNAVAILABLE' });
      this.stats.published++;
      return { published: true, id: envelope.id, bytes };
    } catch (error) {
      this.stats.errors++;
      if (this.failClosed) throw error;
      this.state = 'degraded';
      this.emit('degraded', this.snapshot());
      return { published: false, degraded: true, error: error?.message || String(error) };
    }
  }

  async receive(message) {
    if (!this.enabled || this.state === 'closed') return false;
    const serialized = Buffer.isBuffer(message) || message instanceof Uint8Array
      ? Buffer.from(message).toString('utf8')
      : typeof message === 'string'
        ? message
        : JSON.stringify(message);
    if (typeof serialized !== 'string') return this.reject('invalid-json');
    const bytes = Buffer.byteLength(serialized);
    if (bytes > this.maxBytes) return this.reject('message-too-large');

    let envelope;
    try { envelope = JSON.parse(serialized); }
    catch { return this.reject('invalid-json'); }

    if (
      !envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || envelope.namespace !== this.namespace
      || envelope.schemaVersion !== 1
      || !envelope.id
      || !envelope.type
      || !envelope.nonce
      || !envelope.source
    ) return this.reject('invalid-envelope');

    try { normalizeType(envelope.type); }
    catch { return this.reject('invalid-type'); }
    if (envelope.source === this.nodeId) return false;

    const createdAt = Number(envelope.createdAt);
    const age = Math.abs(Date.now() - createdAt);
    if (!Number.isFinite(createdAt) || !Number.isFinite(age) || age > this.clockSkewMs) return this.reject('stale-envelope');

    this.pruneNonces();
    if (this.nonces.has(String(envelope.nonce))) {
      this.stats.replays++;
      return this.reject('replay');
    }

    if (this.signed) {
      const { signature, ...body } = envelope;
      const expected = hmacSha256(this.key, stableStringify(body), 'base64url');
      if (!signature || !safeEqual(signature, expected)) {
        this.stats.invalidSignatures++;
        return this.reject('invalid-signature');
      }
    }

    while (this.nonces.size >= this.maxNonces) this.nonces.delete(this.nonces.keys().next().value);
    this.nonces.set(String(envelope.nonce), Date.now() + this.nonceTtlMs);
    this.stats.received++;
    this.emit('control', envelope);
    this.emit(envelope.type, envelope.payload, envelope);
    return true;
  }

  reject(reason) {
    this.stats.rejected++;
    this.emit('rejected', { reason, at: Date.now() });
    return false;
  }

  pruneNonces(now = Date.now()) {
    for (const [nonce, expiresAt] of this.nonces) if (expiresAt <= now) this.nonces.delete(nonce);
  }

  _error(error) {
    this.stats.errors++;
    if (this.listenerCount('error') > 0) this.emit('error', error);
    else this.emit('transportError', error);
  }

  snapshot() {
    return {
      enabled: this.enabled,
      state: this.state,
      channel: this.channel,
      namespace: this.namespace,
      signed: this.signed,
      failClosed: this.failClosed,
      nodeId: this.nodeId,
      transport: this.client?.subscribe ? 'redis' : this.events?.on ? 'events' : 'none',
      nonceCount: this.nonces.size,
      stats: { ...this.stats },
    };
  }

  async stop() {
    if (!this.enabled || this.state === 'disabled' || this.state === 'idle') return this;
    if (this.state === 'closed') return this;
    try { await this.subscription?.unsubscribe?.(); }
    catch (error) { this._error(error); }
    this.subscription = null;
    this.nonces.clear();
    this.state = 'idle';
    this.emit('stopped', this.snapshot());
    return this;
  }

  async close() {
    if (this.state === 'closed') return;
    await this.stop();
    this.state = 'closed';
    this.emit('closed');
    this.removeAllListeners();
  }
}

function normalizeType(type) {
  const value = String(type || '').trim();
  if (!TYPE_RE.test(value) || RESERVED_TYPES.has(value.toLowerCase())) {
    throw new SecurityClusterError(`Invalid security cluster message type '${value || '(empty)'}'.`, {
      code: 'SECURITY_CLUSTER_TYPE_INVALID',
      details: { type: value || null },
    });
  }
  return value;
}

export default SecurityClusterBridge;
