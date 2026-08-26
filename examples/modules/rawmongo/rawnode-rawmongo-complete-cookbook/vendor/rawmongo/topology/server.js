'use strict';

import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { Connection, ConnectionPool } from '../core/pool.js';
import { Deadline } from '../core/deadline.js';
import { ServerDescription } from './descriptions.js';
import { RawMongoConnectionError, normalizeMongoError } from '../errors.js';

function safeEmit(emitter, event, payload) {
  if (event === 'error' && emitter.listenerCount('error') === 0) emitter.emit('serverError', payload);
  else emitter.emit(event, payload);
}

export class Server extends EventEmitter {
  constructor(seed, options = {}) {
    super();
    this.seed = Object.freeze({ ...seed });
    this.address = seed.address || seed.socketPath || `${seed.host}:${seed.port}`;
    this.options = options;
    this.pool = new ConnectionPool({ ...options, ...seed, address: this.address });
    this.description = new ServerDescription(this.address);
    this.state = 'closed';
    this._monitorTimer = null;
    this._monitorConnection = null;
    this._checkPromise = null;
    this._closePromise = null;
    this._operationCount = 0;
    this._lastCheckAt = 0;
    this._forwardPoolEvents();
  }

  _forwardPoolEvents() {
    for (const event of [
      'connectionPoolCreated','connectionPoolReady','connectionPoolCleared','connectionPoolClosed',
      'connectionCreated','connectionReady','connectionClosed','connectionCheckedOut','connectionCheckedIn',
      'connectionCheckoutQueued','connectionBackpressure','connectionWriteQueued',
    ]) this.pool.on(event, (payload) => this.emit(event, payload));
    this.pool.on('error', (error) => safeEmit(this, 'error', error));
    this.pool.on('connectionError', (error) => this.emit('serverError', error));
  }

  async connect(options = {}) {
    if (this.state === 'connected') return this;
    if (this.state === 'connecting' && this.pool._connectPromise) { await this.pool._connectPromise; return this; }
    this.state = 'connecting';
    this.emit('serverOpening', { address: this.address });
    try {
      await this.pool.connect(options);
      this.state = 'connected';
      this.updateDescription(this.pool.hello, this.pool.available[0]?.roundTripTimeMS ?? null);
      this._scheduleMonitor(0);
      return this;
    } catch (error) {
      const normalized = normalizeMongoError(error, { server: this.address, phase: 'connect' });
      this.state = 'failed';
      this.updateDescription(null, null, normalized);
      throw normalized;
    }
  }

  updateDescription(hello, roundTripTimeMS = null, error = null, options = {}) {
    const previous = this.description;
    this.description = new ServerDescription(this.address, hello, {
      roundTripTimeMS,
      error,
      operationCount: this._operationCount,
      lastUpdateTime: Date.now(),
      type: options.type,
    });
    if (options.silent !== true) {
      this.emit('serverDescriptionChanged', {
        address: this.address,
        previousDescription: previous,
        newDescription: this.description,
      });
    }
    return this.description;
  }

  invalidate(error, options = {}) {
    const normalized = normalizeMongoError(error, { server: this.address, phase: options.phase || 'monitoring' });
    this.updateDescription(null, null, normalized, { type: 'Unknown' });
    if (options.clearPool !== false) this.pool.clear(normalized);
    return normalized;
  }

  async _ensureMonitorConnection(options = {}) {
    if (this._monitorConnection?.isReady && !this._monitorConnection.isDestroyed) return this._monitorConnection;
    this._monitorConnection?.destroy();
    const connection = new Connection({
      ...this.options,
      ...this.seed,
      id: `monitor:${this.address}`,
      address: this.address,
      generation: this.pool.generation,
      outboundMaxItems: 8,
      outboundHighWaterMarkBytes: Math.min(Number(this.options.outboundHighWaterMarkBytes) || 1024 * 1024, 1024 * 1024),
    });
    connection.on('error', (error) => safeEmit(this, 'error', error));
    connection.on('close', () => { if (this._monitorConnection === connection) this._monitorConnection = null; });
    await connection.connect({
      connectTimeoutMS: options.connectTimeoutMS ?? this.options.connectTimeoutMS,
      handshakeTimeoutMS: options.handshakeTimeoutMS ?? this.options.handshakeTimeoutMS,
      authTimeoutMS: options.authTimeoutMS ?? this.options.authTimeoutMS,
      signal: options.signal,
    });
    this._monitorConnection = connection;
    return connection;
  }

  async check(options = {}) {
    if (this._checkPromise) return this._checkPromise;
    if (this.state === 'closed' || this.state === 'closing') return this.description;

    this._checkPromise = (async () => {
      const heartbeatFrequencyMS = Math.max(500, Number(this.options.heartbeatFrequencyMS) || 10_000);
      const awaitMS = options.awaitMS ?? (this.options.streamingMonitoring === false ? 0 : heartbeatFrequencyMS);
      const deadline = Deadline.from({
        timeoutMS: options.timeoutMS ?? Math.max(heartbeatFrequencyMS + awaitMS + 1000, Number(this.options.connectTimeoutMS) || 10_000),
        signal: options.signal,
      });
      const started = performance.now();
      try {
        const connection = await this._ensureMonitorConnection(deadline.phaseOptions('monitorConnect'));
        const command = {
          hello: 1,
          helloOk: true,
          $db: 'admin',
          ...(this.description.topologyVersion && awaitMS > 0
            ? { topologyVersion: this.description.topologyVersion, maxAwaitTimeMS: awaitMS }
            : {}),
        };
        const reply = await connection.command(command, {
          ...deadline.phaseOptions('heartbeat'),
          internal: true,
          timeoutMS: deadline.remainingMS(),
        });
        const durationMS = performance.now() - started;
        const previousRTT = this.description.roundTripTimeMS;
        // Awaitable hello duration includes server wait time; use handshake RTT when available.
        const sampleRTT = command.maxAwaitTimeMS
          ? Math.max(0, durationMS - command.maxAwaitTimeMS)
          : durationMS;
        const roundTripTimeMS = Number.isFinite(previousRTT)
          ? previousRTT * 0.8 + sampleRTT * 0.2
          : sampleRTT;
        this._lastCheckAt = Date.now();
        this.updateDescription(reply, roundTripTimeMS);
        this.emit('serverHeartbeatSucceeded', { address: this.address, durationMS, reply });
        return this.description;
      } catch (error) {
        const normalized = normalizeMongoError(error, { server: this.address, phase: 'heartbeat' });
        this._monitorConnection?.destroy(normalized);
        this._monitorConnection = null;
        this.invalidate(normalized, { clearPool: true, phase: 'heartbeat' });
        this.emit('serverHeartbeatFailed', { address: this.address, durationMS: performance.now() - started, error: normalized });
        return this.description;
      } finally {
        this._checkPromise = null;
      }
    })();
    return this._checkPromise;
  }

  _setOperationCount(value) {
    this._operationCount = Math.max(0, Number(value) || 0);
    this.description = this.description.withOperationCount(this._operationCount);
  }

  async acquire(options = {}) {
    this._setOperationCount(this._operationCount + 1);
    try { return await this.pool.acquire(options); }
    catch (error) { this._setOperationCount(this._operationCount - 1); throw error; }
  }

  release(connection) {
    this._setOperationCount(this._operationCount - 1);
    this.pool.release(connection);
  }

  clear(error) { this.pool.clear(error); }

  /**
   * Rotate connection-scoped settings without replacing the public Server
   * object. Existing checked-out sockets become stale; all future pool and
   * monitor connections use the new credentials/TLS policy.
   */
  updateConnectionOptions(patch = {}, options = {}) {
    const merged = {
      ...this.options,
      ...patch,
      ...(patch.tlsOptions
        ? { tlsOptions: { ...(this.options.tlsOptions || {}), ...patch.tlsOptions } }
        : {}),
    };
    this.options = merged;
    this.pool.options = {
      ...this.pool.options,
      ...patch,
      ...(patch.tlsOptions
        ? { tlsOptions: { ...(this.pool.options.tlsOptions || {}), ...patch.tlsOptions } }
        : {}),
    };

    this._monitorConnection?.destroy();
    this._monitorConnection = null;

    if (options.clear !== false) {
      this.pool.clear(options.error || new RawMongoConnectionError(
        options.reason || 'MongoDB connection security settings rotated',
        { server: this.address, phase: 'configurationRotation', retryable: true },
      ));
    }
    if (this.state === 'connected') this.requestCheck();
    return this;
  }

  requestCheck() {
    if (this.state !== 'connected') return;
    const elapsed = Date.now() - this._lastCheckAt;
    const minimum = Math.max(500, Number(this.options.minHeartbeatFrequencyMS) || 500);
    this._scheduleMonitor(Math.max(0, minimum - elapsed), true);
  }

  _scheduleMonitor(delay = null, replace = false) {
    if (this.state !== 'connected' || this.options.monitoring === false) return;
    if (this._monitorTimer && !replace) return;
    if (this._monitorTimer) clearTimeout(this._monitorTimer);
    const interval = delay == null
      ? Math.max(Number(this.options.minHeartbeatFrequencyMS) || 500, Number(this.options.heartbeatFrequencyMS) || 10_000)
      : Math.max(0, Number(delay));
    this._monitorTimer = setTimeout(async () => {
      this._monitorTimer = null;
      if (this.state !== 'connected') return;
      await this.check();
      this._scheduleMonitor();
    }, interval);
    this._monitorTimer.unref?.();
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.state === 'closed') return Promise.resolve(this.snapshot());
    this.state = 'closing';
    if (this._monitorTimer) clearTimeout(this._monitorTimer);
    this._monitorTimer = null;
    this._monitorConnection?.destroy();
    this._monitorConnection = null;
    this._closePromise = (async () => {
      await this.pool.close(options);
      this.state = 'closed';
      const snapshot = this.snapshot();
      this.emit('serverClosed', { address: this.address, snapshot });
      return snapshot;
    })();
    return this._closePromise;
  }

  snapshot() {
    return Object.freeze({
      address: this.address,
      state: this.state,
      operationCount: this._operationCount,
      description: this.description.toJSON(),
      pool: this.pool.snapshot(),
      monitor: this._monitorConnection?.snapshot?.() || null,
    });
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
