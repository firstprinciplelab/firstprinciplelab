'use strict';
// src/redis/topology/SentinelTopology.js
import { EventEmitter } from 'node:events';
import { RawNodeRedis } from '../client.js';
import { RedisTopologyError } from '../public/errors.js';
import { endpointId, mapEndpoint, parseRedisAddress } from './Endpoint.js';

function text(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function normalizeSentinels(input) {
  const list = Array.isArray(input) ? input : [input];
  return list.filter(Boolean).map((item) => parseRedisAddress(item, 26379));
}

function jitter(delay, ratio = 0.15) {
  const spread = Math.max(0, delay * ratio);
  return Math.max(0, Math.floor(delay + Math.random() * spread * 2 - spread));
}

export class SentinelTopology extends EventEmitter {
  constructor(sentinels, masterName, options = {}) {
    super();
    this.sentinels = normalizeSentinels(sentinels);
    if (!this.sentinels.length) throw new RedisTopologyError('At least one Redis Sentinel endpoint is required.', { code: 'REDIS_SENTINEL_ENDPOINTS_REQUIRED' });
    if (!masterName) throw new RedisTopologyError('Redis Sentinel masterName is required.', { code: 'REDIS_SENTINEL_MASTER_REQUIRED' });

    this.masterName = String(masterName);
    this.options = {
      quorum: 1,
      pollIntervalMs: 10_000,
      connectTimeoutMs: 5_000,
      commandTimeoutMs: 5_000,
      retryDelayMs: 250,
      retryDelayMaxMs: 5_000,
      retryJitterRatio: 0.15,
      subscribeSwitchMaster: true,
      verifyRole: true,
      ...options,
    };
    this.current = null;
    this.generation = 0;
    this.updatedAt = 0;
    this.clients = new Map();
    this.subscriptions = [];
    this._pollTimer = null;
    this._resolvePromise = null;
    this._closed = false;
    this._attempt = 0;
    this.stats = {
      resolutions: 0,
      resolutionErrors: 0,
      switches: 0,
      polls: 0,
      switchMessages: 0,
      verificationFailures: 0,
    };
  }

  async resolve(options = {}) {
    if (this._resolvePromise && !options.force) return this._resolvePromise;
    const task = this._resolve(options);
    const wrapped = task.finally(() => {
      if (this._resolvePromise === wrapped) this._resolvePromise = null;
    });
    this._resolvePromise = wrapped;
    return wrapped;
  }

  async _resolve(options = {}) {
    if (this._closed) throw new RedisTopologyError('Redis Sentinel topology is closed.', { code: 'REDIS_SENTINEL_CLOSED' });
    this.stats.resolutions++;
    const results = await Promise.allSettled(this.sentinels.map(async (sentinel) => {
      const client = await this._sentinelClient(sentinel);
      const reply = await client.sendCommand(['SENTINEL', 'GET-MASTER-ADDR-BY-NAME', this.masterName], {
        timeoutMs: this.options.commandTimeoutMs,
        dedicated: false,
      });
      if (!Array.isArray(reply) || reply.length < 2) {
        throw new RedisTopologyError(`Sentinel ${endpointId(sentinel)} returned no master for ${this.masterName}.`, {
          code: 'REDIS_SENTINEL_MASTER_NOT_FOUND',
        });
      }
      const announced = { host: text(reply[0]), port: Number(text(reply[1])) || 6379 };
      const endpoint = mapEndpoint(announced, this.options.mapEndpoint, {
        masterName: this.masterName,
        sentinel,
        announced,
      });
      return { sentinel, endpoint, announced };
    }));

    const votes = new Map();
    const errors = [];
    for (let index = 0; index < results.length; index++) {
      const result = results[index];
      if (result.status === 'fulfilled') {
        const id = endpointId(result.value.endpoint);
        let vote = votes.get(id);
        if (!vote) votes.set(id, (vote = { ...result.value, id, votes: 0, voters: [] }));
        vote.votes++;
        vote.voters.push(endpointId(result.value.sentinel));
      } else {
        errors.push({ sentinel: endpointId(this.sentinels[index]), error: result.reason?.message || String(result.reason) });
      }
    }

    const candidates = Array.from(votes.values()).sort((a, b) => b.votes - a.votes);
    const winner = candidates[0];
    const quorum = Math.max(1, Number(options.quorum || this.options.quorum));
    if (!winner || winner.votes < quorum) {
      this.stats.resolutionErrors++;
      throw new RedisTopologyError(`Redis Sentinel quorum was not reached for master ${this.masterName}.`, {
        code: 'REDIS_SENTINEL_QUORUM_FAILED',
        details: { quorum, candidates, errors },
      });
    }

    if (this.options.verifyRole !== false) await this._verifyMaster(winner.endpoint);
    return this._accept(winner.endpoint, {
      source: options.source || 'sentinel-query',
      votes: winner.votes,
      voters: winner.voters,
      announced: winner.announced,
    });
  }

  async start() {
    if (this._closed) return;
    if (this.options.subscribeSwitchMaster !== false && !this.subscriptions.length) {
      await Promise.allSettled(this.sentinels.map(async (sentinel) => {
        const client = await this._sentinelClient(sentinel);
        const subscription = client.subscribe('+switch-master', (payload) => {
          this._handleSwitchMaster(payload, sentinel).catch((error) => this.emit('error', error));
        });
        this.subscriptions.push(subscription);
        await subscription.ready?.();
      }));
    }
    const interval = Number(this.options.pollIntervalMs);
    if (interval > 0 && !this._pollTimer) {
      this._pollTimer = setInterval(() => {
        this.stats.polls++;
        this.resolve({ source: 'poll', force: true }).catch((error) => this.emit('poll:error', error));
      }, interval);
      this._pollTimer.unref?.();
    }
  }

  async stop() {
    this._closed = true;
    if (this._pollTimer) clearInterval(this._pollTimer);
    this._pollTimer = null;
    await Promise.allSettled(this.subscriptions.splice(0).map((subscription) => subscription.unsubscribe?.() || subscription?.()));
    const clients = Array.from(this.clients.values());
    this.clients.clear();
    await Promise.allSettled(clients.map((client) => client.close?.({ drain: false, timeoutMs: 1_000 })));
  }

  async retryResolve(options = {}) {
    let lastError;
    const maxAttempts = Math.max(1, Number(options.maxAttempts || Infinity));
    while (!this._closed && this._attempt < maxAttempts) {
      this._attempt++;
      try {
        const endpoint = await this.resolve({ source: options.source || 'retry', force: true });
        this._attempt = 0;
        return endpoint;
      } catch (error) {
        lastError = error;
        const raw = Math.min(Number(this.options.retryDelayMaxMs), Number(this.options.retryDelayMs) * (2 ** Math.min(10, this._attempt - 1)));
        const delay = jitter(raw, Number(this.options.retryJitterRatio));
        this.emit('retry', { attempt: this._attempt, delay, error });
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, delay);
          timer.unref?.();
        });
      }
    }
    throw lastError || new RedisTopologyError('Redis Sentinel resolution stopped.', { code: 'REDIS_SENTINEL_RESOLUTION_STOPPED' });
  }

  snapshot() {
    return {
      masterName: this.masterName,
      current: this.current ? { ...this.current } : null,
      generation: this.generation,
      updatedAt: this.updatedAt,
      ageMs: this.updatedAt ? Date.now() - this.updatedAt : null,
      sentinels: this.sentinels.map((endpoint) => ({ ...endpoint })),
      connectedSentinels: this.clients.size,
      stats: { ...this.stats },
    };
  }

  async _sentinelClient(endpoint) {
    const id = endpointId(endpoint);
    let client = this.clients.get(id);
    if (client && client.isReady?.()) return client;
    if (client) this.clients.delete(id);

    const sentinelOptions = this.options.sentinelOptions || {};
    client = new RawNodeRedis({
      ...sentinelOptions,
      ...endpoint,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      autoReconnect: true,
      profile: sentinelOptions.profile || 'enterprise',
      protocol: sentinelOptions.protocol || 2,
      username: sentinelOptions.username,
      password: sentinelOptions.password,
      tls: sentinelOptions.tls,
      database: 0,
      bootstrap: { ...(sentinelOptions.bootstrap || {}), setInfo: false },
      publisher: { enabled: false },
      roles: { enabled: false },
    });
    client.on('error', (error) => this.emit('sentinel:error', { sentinel: endpoint, error }));
    await client.connectAsync({ timeoutMs: this.options.connectTimeoutMs });
    this.clients.set(id, client);
    return client;
  }

  async _verifyMaster(endpoint) {
    const masterOptions = this.options.masterOptions || {};
    const client = new RawNodeRedis({
      ...masterOptions,
      ...endpoint,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      autoReconnect: false,
      bootstrap: { ...(masterOptions.bootstrap || {}), setInfo: false },
      publisher: { enabled: false },
      roles: { enabled: false },
    });
    try {
      await client.connectAsync({ timeoutMs: this.options.connectTimeoutMs });
      const role = await client.sendCommand(['ROLE'], { timeoutMs: this.options.commandTimeoutMs, dedicated: false });
      const actual = Array.isArray(role) ? text(role[0]).toLowerCase() : '';
      if (actual !== 'master') {
        this.stats.verificationFailures++;
        throw new RedisTopologyError(`Sentinel candidate ${endpointId(endpoint)} reported ROLE ${actual || 'unknown'}.`, {
          code: 'REDIS_SENTINEL_ROLE_MISMATCH',
          details: { expected: 'master', actual },
        });
      }
    } finally {
      await client.close({ drain: false, timeoutMs: 500 }).catch(() => client.disconnect());
    }
  }

  _accept(endpoint, metadata = {}) {
    const changed = !this.current || endpointId(this.current) !== endpointId(endpoint);
    const previous = this.current;
    this.current = Object.freeze({ ...endpoint });
    this.updatedAt = Date.now();
    if (changed) {
      this.generation++;
      if (previous) this.stats.switches++;
      const event = { endpoint: this.current, previous, generation: this.generation, metadata };
      this.emit('change', event);
    }
    this.emit('resolved', { endpoint: this.current, generation: this.generation, metadata });
    return this.current;
  }

  async _handleSwitchMaster(payload, sentinel) {
    this.stats.switchMessages++;
    const parts = text(payload).trim().split(/\s+/);
    if (parts.length < 5 || parts[0] !== this.masterName) return;
    const announced = { host: parts[3], port: Number(parts[4]) || 6379 };
    const endpoint = mapEndpoint(announced, this.options.mapEndpoint, {
      masterName: this.masterName,
      sentinel,
      announced,
      source: '+switch-master',
    });
    if (this.options.verifyRole !== false) await this._verifyMaster(endpoint);
    this._accept(endpoint, { source: '+switch-master', sentinel: endpointId(sentinel), announced });
  }
}

export default SentinelTopology;
