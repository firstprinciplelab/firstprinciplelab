'use strict';
// src/redis/skins/sentinel/index.js
import { RawNodeRedis } from '../../client.js';
import { SentinelTopology } from '../../topology/SentinelTopology.js';
import { RedisTopologyError } from '../../public/errors.js';
import { endpointId } from '../../topology/Endpoint.js';

export class RedisSentinel extends RawNodeRedis {
  constructor(sentinels, masterName, options = {}) {
    const autoConnect = options.autoConnect !== false && options.lazyConnect !== true;
    const sentinelConfig = options.sentinel && typeof options.sentinel === 'object' ? options.sentinel : {};
    const baseOptions = {
      ...options,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      autoReconnect: false,
    };
    super(baseOptions);

    this.sentinels = Array.isArray(sentinels) ? sentinels.slice() : [sentinels];
    this.masterName = String(masterName || '');
    this._sentinelClosed = false;
    this._sentinelConnectPromise = null;
    this._failoverPromise = null;
    this._topologyApplyPromise = Promise.resolve();
    this._appliedGeneration = 0;
    this._requestedAutoConnect = autoConnect;

    this.topology = new SentinelTopology(this.sentinels, this.masterName, {
      ...sentinelConfig,
      mapEndpoint: sentinelConfig.mapEndpoint || options.mapEndpoint,
      sentinelOptions: {
        profile: options.profile,
        username: sentinelConfig.username,
        password: sentinelConfig.password,
        tls: sentinelConfig.tls,
        connectTimeout: sentinelConfig.connectTimeout || options.connectTimeout,
        protocol: sentinelConfig.protocol || 2,
        bootstrap: { setInfo: false, ...(sentinelConfig.bootstrap || {}) },
      },
      masterOptions: {
        ...baseOptions,
        autoConnect: false,
        lazyConnect: true,
        autoReconnect: false,
        publisher: { enabled: false },
        roles: { enabled: false },
      },
    });

    this.topology.on('change', (event) => {
      this._handleTopologyChange(event).catch((error) => this._emitSafe('sentinel:error', error));
    });
    this.topology.on('retry', (info) => this._emitSafe('reconnecting', { source: 'sentinel', ...info }));
    this.topology.on('sentinel:error', (info) => this._emitSafe('sentinel:node-error', info));
    this.topology.on('poll:error', (error) => this._emitSafe('sentinel:poll-error', error));
    this.topology.on('error', (error) => this._emitSafe('sentinel:error', error));

    this.connection.on('disconnect', () => {
      if (!this._sentinelClosed && !this._closing) void this._recoverFromDisconnect();
    });

    if (autoConnect) queueMicrotask(() => this.connect());
  }

  connect() {
    if (this._sentinelClosed) {
      this._sentinelClosed = false;
      this._closed = false;
    }
    if (!this._sentinelConnectPromise && !this.isReady()) {
      this._sentinelConnectPromise = this._connectThroughSentinel()
        .catch((error) => {
          if (this.listenerCount('error')) this.emit('error', error);
          else this._emitSafe('sentinel:error', error);
          throw error;
        })
        .finally(() => { this._sentinelConnectPromise = null; });
      this._sentinelConnectPromise.catch(() => {});
    }
    return this;
  }

  async connectAsync() {
    if (this.isReady()) return this;
    this.connect();
    await this._sentinelConnectPromise;
    return this;
  }

  async _connectThroughSentinel() {
    this.status = 'resolving';
    const endpoint = await this.topology.resolve({ source: 'connect', force: true });
    await this._applyMaster(endpoint, { reconnect: false, generation: this.topology.generation, source: 'connect' });
    RawNodeRedis.prototype.connect.call(this);
    await this.connection.connectAsync({ timeoutMs: this.options.connectTimeout });
    await this.topology.start();
    this.status = 'ready';
    return this;
  }

  _handleTopologyChange(event) {
    const task = this._topologyApplyPromise.then(async () => {
      if (event.generation <= this._appliedGeneration) return this.topology.current;
      return this._applyMaster(event.endpoint, {
        reconnect: this.connection?.socket != null || this.isReady(),
        generation: event.generation,
        source: event.metadata?.source || event.source || 'sentinel-change',
        previous: event.previous,
      });
    });
    this._topologyApplyPromise = task.catch(() => {});
    return task;
  }

  async _applyMaster(endpoint, options = {}) {
    if (!endpoint) throw new RedisTopologyError('Redis Sentinel resolved an empty master endpoint.', { code: 'REDIS_SENTINEL_MASTER_NOT_FOUND' });
    const previous = { host: this.options.host, port: this.options.port };
    const changed = endpointId(previous) !== endpointId(endpoint);
    if (changed) {
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();
    }

    this.options.host = endpoint.host;
    this.options.port = endpoint.port;
    this.options.path = endpoint.path;
    this.options.tls = endpoint.tls || this.options.tls;

    // Leases and blocking commands are connection-affine. Destroy all role
    // pools before exposing the new generation so no stale master connection
    // can be returned to application code.
    if (changed && this._rolePools.size) {
      await Promise.allSettled(Array.from(this._rolePools.values(), (pool) => pool.close({ force: true })));
      this._rolePools.clear();
    }

    const reconnect = options.reconnect === true;
    this.connection.setEndpoint(endpoint, { reconnect });
    if (this.publisher) this.publisher.setEndpoint(endpoint, { reconnect });
    if (changed) await this.pubsub?.setEndpoint?.(endpoint, { reconnect: true, timeoutMs: 500 });
    if (reconnect) {
      await this.connection.connectAsync({ timeoutMs: this.options.connectTimeout });
    }

    this._appliedGeneration = Math.max(this._appliedGeneration, Number(options.generation || 0));
    this._observability.record('sentinel:master', {
      endpoint,
      previous,
      changed,
      generation: this._appliedGeneration,
      source: options.source,
    });
    this._emitSafe(changed ? 'sentinel:switch-master' : 'sentinel:master', {
      endpoint,
      previous,
      generation: this._appliedGeneration,
      source: options.source,
    });
    return endpoint;
  }

  async _recoverFromDisconnect() {
    if (this._failoverPromise || this._sentinelClosed) return this._failoverPromise;
    this.status = 'reconnecting';
    this._failoverPromise = (async () => {
      const endpoint = await this.topology.retryResolve({ source: 'disconnect' });
      await this._applyMaster(endpoint, {
        reconnect: false,
        generation: this.topology.generation,
        source: 'disconnect',
      });
      RawNodeRedis.prototype.connect.call(this);
      await this.connection.connectAsync({ timeoutMs: this.options.connectTimeout });
      this.status = 'ready';
      this._emitSafe('sentinel:recovered', { endpoint, generation: this.topology.generation });
      return this;
    })().finally(() => { this._failoverPromise = null; });
    return this._failoverPromise;
  }

  async refreshTopology(options = {}) {
    const endpoint = await this.topology.resolve({
      source: options.source || 'manual-refresh',
      force: options.force !== false,
      quorum: options.quorum,
    });
    await this._handleTopologyChange({
      endpoint,
      generation: this.topology.generation,
      source: options.source || 'manual-refresh',
    });
    return endpoint;
  }

  duplicate(overrides = {}) {
    // Role clients inherit the currently verified master endpoint. Pools are
    // destroyed and rebuilt automatically whenever the topology generation
    // changes, keeping this hot path lightweight and failover-safe.
    return new RawNodeRedis({
      ...this.options,
      ...this.topology.current,
      ...overrides,
      driver: 'standalone',
      autoConnect: overrides.autoConnect ?? false,
      lazyConnect: overrides.lazyConnect ?? true,
      autoReconnect: false,
      publisher: { ...(this.options.publisher || {}), enabled: false },
      roles: { ...(this.options.roles || {}), enabled: false },
    });
  }

  capabilities() {
    return {
      ...super.capabilities(),
      standalone: false,
      sentinel: true,
      masterName: this.masterName,
      failoverGeneration: this.topology.generation,
    };
  }

  snapshot() {
    return {
      ...super.snapshot(),
      sentinel: this.topology.snapshot(),
      failoverInProgress: !!this._failoverPromise,
    };
  }

  health() {
    const base = super.health();
    const topology = this.topology.snapshot();
    return {
      ...base,
      status: this._failoverPromise ? 'degraded' : base.status,
      sentinel: topology,
      masterVerified: !!topology.current,
    };
  }

  async close(options = {}) {
    if (this._sentinelClosed) return;
    this._sentinelClosed = true;
    await this.topology.stop();
    await super.close(options);
  }

  disconnect() {
    this._sentinelClosed = true;
    void this.topology.stop();
    super.disconnect();
  }
}

export default RedisSentinel;

export { SentinelTopology };
export function createSentinel(sentinels, masterName, options = {}) {
  return new RedisSentinel(sentinels, masterName, options);
}
