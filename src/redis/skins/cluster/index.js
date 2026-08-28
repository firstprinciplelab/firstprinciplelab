'use strict';

// src/redis/skins/cluster/index.js

import { EventEmitter } from 'node:events';
import { Buffer } from 'node:buffer';
import { calculateSlot } from '../../utils/crc16.js';
import { getCommandKeys, getCommandSlot } from '../../utils/keyspec.js';
import { getCommandMetadata, canRetryAfter } from '../../commands/metadata.js';
import { installCommandMethods } from '../../commands/methods.js';
import { RedisTopologyError, RawNodeRedisError, wrapRedisError } from '../../public/errors.js';
import { ClusterTopology } from '../../topology/ClusterTopology.js';
import { ClusterNodeRegistry } from '../../topology/ClusterNodeRegistry.js';
import { endpointId, mapEndpoint, parseRedirection } from '../../topology/Endpoint.js';
import { ScriptManager } from '../../utils/scripts.js';
import { StreamManager } from '../../utils/streams.js';
import { FunctionManager } from '../../features/functions/FunctionManager.js';
import { RedisPrimitives } from '../../features/primitives/index.js';
import { EnterpriseStreams } from '../../features/streams/EnterpriseStreams.js';
import { RedisNamespaceClient, RedisCodecClient, codecs } from '../../features/codecs/index.js';
import { TransactionChain } from '../fluent/transaction.js';
import { RedisObservability } from '../../observability/index.js';
import { normalizeRedisOptions } from '../../config/options.js';

const TRANSIENT = /^(?:TRYAGAIN|CLUSTERDOWN|LOADING|READONLY)\b/i;

function text(value) {
  return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
}

function sleep(ms, signal) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const error = new Error('Redis Cluster retry was aborted.');
      error.code = 'REDIS_COMMAND_ABORTED';
      reject(error);
      return;
    }
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    if (signal) {
      const abort = () => {
        clearTimeout(timer);
        const error = new Error('Redis Cluster retry was aborted.');
        error.code = 'REDIS_COMMAND_ABORTED';
        reject(error);
      };
      signal.addEventListener('abort', abort, { once: true });
    }
  });
}

function normalizeNodes(input) {
  const list = Array.isArray(input) ? input : [input];
  return list.filter(Boolean).map((node) => {
    if (typeof node === 'string') {
      const index = node.lastIndexOf(':');
      return index > 0 && node.indexOf(':') === index
        ? { host: node.slice(0, index), port: Number(node.slice(index + 1)) || 6379 }
        : { host: node, port: 6379 };
    }
    return { host: node.host || node.hostname, port: Number(node.port) || 6379 };
  }).filter((node) => node.host);
}

function aggregateSubscription(factory) {
  let handles = [];
  let closed = false;
  const readyPromise = Promise.resolve().then(factory).then(async (created) => {
    handles = Array.isArray(created) ? created : [created];
    await Promise.all(handles.filter(Boolean).map((handle) => handle.ready?.() || undefined));
    return callable;
  });
  const callable = async () => callable.unsubscribe();
  callable.ready = () => readyPromise;
  callable.pause = () => { for (const handle of handles) handle?.pause?.(); return callable; };
  callable.resume = () => { for (const handle of handles) handle?.resume?.(); return callable; };
  callable.unsubscribe = async () => {
    if (closed) return false;
    closed = true;
    const current = await readyPromise.then(() => handles, () => handles);
    await Promise.allSettled(current.map((handle) => handle?.unsubscribe?.() || handle?.()));
    return true;
  };
  callable.close = callable.unsubscribe;
  callable[Symbol.asyncDispose] = callable.unsubscribe;
  return callable;
}

export class RedisCluster extends EventEmitter {
  constructor(startupNodes, options = {}) {
    super();
    options = normalizeRedisOptions({ ...options, driver: 'cluster' });
    this.startupNodes = normalizeNodes(startupNodes);
    if (!this.startupNodes.length) throw new RedisTopologyError('Redis Cluster requires at least one startup node.', { code: 'REDIS_CLUSTER_SEEDS_REQUIRED' });

    this.options = {
      maxRedirects: 8,
      maxTransientRetries: 3,
      retryDelayMs: 25,
      retryDelayMaxMs: 500,
      topologyRefreshIntervalMs: 30_000,
      requireFullCoverage: true,
      preferClusterShards: true,
      readPolicy: 'master',
      unknownClusterKeys: options.commandPolicy?.unknownClusterKeys || 'fallback',
      ...options,
    };
    this.options.cluster = { ...(options.cluster || {}) };
    for (const key of ['maxRedirects', 'maxTransientRetries', 'retryDelayMs', 'retryDelayMaxMs', 'topologyRefreshIntervalMs', 'requireFullCoverage', 'preferClusterShards', 'readPolicy', 'unknownClusterKeys']) {
      if (this.options.cluster[key] !== undefined) this.options[key] = this.options.cluster[key];
    }

    this.status = 'wait';
    this.ready = false;
    this.topology = null;
    this.registry = new ClusterNodeRegistry({
      ...options,
      clientOptions: { ...options, driver: 'standalone' },
      mapEndpoint: options.mapEndpoint || options.cluster?.mapEndpoint,
    });
    this.nodes = this.registry.clients; // compatibility
    this.slots = new Array(16_384).fill(null); // compatibility client pointers
    this._connectPromise = null;
    this._refreshPromise = null;
    this._refreshTimer = null;
    this._roundRobin = 0;
    this._closed = false;
    this._observability = new RedisObservability({
      ...(options.observability || {}),
      enabled: options.observability?.enabled !== false,
    });
    this._metrics = {
      commands: 0,
      errors: 0,
      moved: 0,
      ask: 0,
      transientRetries: 0,
      topologyRefreshes: 0,
      topologyFailures: 0,
      pipelines: 0,
      scatteredCommands: 0,
    };

    this.scripts = new ScriptManager(this, options.scripts || {});
    this.streams = new StreamManager(this, options.streams || {});
    this.functions = new FunctionManager(this, options.functions || {});
    this.primitives = new RedisPrimitives(this, options.primitives || {});
    this.enterpriseStreams = new EnterpriseStreams(this, this.streams);

    this._forwardRegistryEvents();
    if (options.autoConnect !== false && options.lazyConnect !== true) {
      queueMicrotask(() => this.connect().catch((error) => this._emitError(error)));
    }
  }

  get connection() { return null; }
  get protocol() { return this.options.protocol || 2; }
  isReady() { return this.ready && this.status === 'ready'; }
  isConnecting() { return this.status === 'connecting' || this.status === 'refreshing'; }
  isClosed() { return this._closed || this.status === 'closed'; }

  async connect() {
    if (this.isReady()) return this;
    if (this._connectPromise) return this._connectPromise;
    this._closed = false;
    this.status = 'connecting';
    this._connectPromise = this._connectFromSeeds().finally(() => { this._connectPromise = null; });
    return this._connectPromise;
  }

  connectAsync() { return this.connect(); }

  async _connectFromSeeds() {
    const errors = [];
    for (const seed of this.startupNodes) {
      let client;
      try {
        client = await this.registry.getByEndpoint(seed, { role: 'topology' });
        await this.refreshTopology({ client, reason: 'startup', force: true });
        this.ready = true;
        this.status = 'ready';
        this._scheduleRefresh();
        this.emit('ready', { topology: this.topology.snapshot() });
        return this;
      } catch (error) {
        errors.push({ seed: endpointId(seed), error: error?.message || String(error) });
        this.emit('seed:error', { seed, error });
      }
    }
    this.status = 'closed';
    throw new RedisTopologyError('Could not connect to any Redis Cluster startup node.', {
      code: 'REDIS_CLUSTER_SEEDS_UNREACHABLE',
      details: errors,
    });
  }

  async refreshTopology(options = {}) {
    if (this._refreshPromise && !options.force) return this._refreshPromise;
    const task = this._doRefresh(options);
    const wrapped = task.finally(() => {
      if (this._refreshPromise === wrapped) this._refreshPromise = null;
    });
    this._refreshPromise = wrapped;
    return wrapped;
  }

  async _doRefresh(options = {}) {
    const previousStatus = this.status;
    if (this.ready) this.status = 'refreshing';
    const startedAt = Date.now();
    try {
      const client = options.client || await this._coordinatorClient();
      const generation = (this.topology?.generation || 0) + 1;
      let topology;
      let shardsError;

      if (this.options.preferClusterShards !== false) {
        try {
          const reply = await client.sendCommand(['CLUSTER', 'SHARDS'], { dedicated: false });
          topology = ClusterTopology.fromShards(reply, {
            generation,
            mapEndpoint: this.registry.mapEndpoint,
            requireFullCoverage: this.options.requireFullCoverage === true,
          });
        } catch (error) {
          shardsError = error;
        }
      }

      if (!topology) {
        const reply = await client.sendCommand(['CLUSTER', 'SLOTS'], { dedicated: false });
        topology = ClusterTopology.fromSlots(reply, {
          generation,
          mapEndpoint: this.registry.mapEndpoint,
          requireFullCoverage: this.options.requireFullCoverage === true,
        });
      }

      if (this.topology?.complete && !topology.complete && this.options.allowTopologyRegression !== true) {
        throw new RedisTopologyError('Refusing to replace a complete Redis Cluster topology with an incomplete snapshot.', {
          code: 'REDIS_CLUSTER_TOPOLOGY_REGRESSION',
          details: { previous: this.topology.snapshot(), incoming: topology.snapshot() },
        });
      }

      this.topology = topology;
      this._rebuildCompatibilitySlots();
      this.scripts?.markUnloaded?.();
      this.functions?.invalidate?.();
      this._metrics.topologyRefreshes++;
      this._observability.metrics.inc('topology_refresh_total', 1, { outcome: 'success' });
      this._observability.metrics.observe('topology_refresh_seconds', (Date.now() - startedAt) / 1000);
      this._observability.record('cluster:topology', { reason: options.reason, topology: topology.snapshot(), shardsError: shardsError?.message });
      this.emit('topology', topology.snapshot());
      if (this.ready) this.status = 'ready';
      return topology;
    } catch (error) {
      this._metrics.topologyFailures++;
      this._observability.metrics.inc('topology_refresh_total', 1, { outcome: 'error' });
      this._observability.record('cluster:topology-error', { reason: options.reason, error: error?.message });
      if (this.ready) this.status = previousStatus === 'refreshing' ? 'ready' : previousStatus;
      throw error;
    }
  }

  async sendCommand(args, options = {}) {
    if (!Array.isArray(args) || !args.length) throw new TypeError('Redis Cluster command must be a non-empty array.');
    if (!this.isReady()) await this.connect();
    const metadata = getCommandMetadata(args);
    const explicitKey = options.routeBy ?? options.routeKey;
    const slot = explicitKey !== undefined
      ? calculateSlot(explicitKey)
      : getCommandSlot(args, { unknown: options.unknownClusterKeys || this.options.unknownClusterKeys });
    return this._executeRouted(args, slot, metadata, options);
  }

  async sendCommandToKey(key, args, options = {}) {
    if (!this.isReady()) await this.connect();
    return this._executeRouted(args, calculateSlot(key), getCommandMetadata(args), { ...options, routeBy: key });
  }

  async _executeRouted(args, initialSlot, metadata, options = {}) {
    const command = text(args[0]).toUpperCase();
    const history = [];
    let slot = initialSlot;
    let forcedEndpoint = null;
    let ask = false;
    let transientAttempt = 0;
    const maxRedirects = Number(options.maxRedirects ?? this.options.maxRedirects);

    for (let attempt = 0; attempt <= maxRedirects; attempt++) {
      let node;
      let client;
      try {
        if (forcedEndpoint) {
          node = { id: endpointId(forcedEndpoint), endpoint: forcedEndpoint, role: 'master' };
          client = await this.registry.get(node);
        } else {
          node = this._selectNode(slot, metadata, options);
          client = await this.registry.get(node, { readOnly: node.role === 'replica' });
        }

        history.push({ attempt, slot, node: endpointId(node.endpoint), ask, at: Date.now() });
        this._metrics.commands++;

        let result;
        if (ask) {
          result = await client.withRole('transaction', async (exclusive) => {
            await exclusive.sendCommand(['ASKING'], { dedicated: false, role: 'transaction' });
            return exclusive.sendCommand(args, { ...options, dedicated: false, role: 'transaction' });
          }, { signal: options.signal, timeoutMs: options.acquireTimeoutMs, destroyOnError: true });
        } else {
          result = await client.sendCommand(args, { ...options, dedicated: options.dedicated });
        }

        this._observability.metrics.inc('commands_total', 1, { command, outcome: 'resolved' });
        return result;
      } catch (error) {
        const redirect = parseRedirection(error?.message);
        if (redirect) {
          slot = redirect.slot;
          forcedEndpoint = mapEndpoint(redirect.endpoint, this.registry.mapEndpoint, { slot, redirect: redirect.type });
          ask = redirect.type === 'ASK';
          if (ask) {
            this._metrics.ask++;
            this._observability.metrics.inc('ask_total');
          } else {
            this._metrics.moved++;
            this._observability.metrics.inc('moved_total');
            this._applyMoved(slot, forcedEndpoint);
            queueMicrotask(() => this.refreshTopology({ reason: 'MOVED' }).catch((refreshError) => this.emit('topology:error', refreshError)));
          }
          history[history.length - 1].result = redirect.type;
          continue;
        }

        const message = String(error?.message || error);
        const transient = TRANSIENT.exec(message);
        const retryable = transient && transientAttempt < Number(this.options.maxTransientRetries) && canRetryAfter(error, metadata);
        if (retryable) {
          transientAttempt++;
          this._metrics.transientRetries++;
          history[history.length - 1].result = transient[0].toUpperCase();
          if (/READONLY|CLUSTERDOWN/i.test(transient[0])) {
            await this.refreshTopology({ reason: transient[0] }).catch(() => {});
          }
          const delay = Math.min(Number(this.options.retryDelayMaxMs), Number(this.options.retryDelayMs) * (2 ** (transientAttempt - 1)));
          await sleep(delay, options.signal);
          forcedEndpoint = null;
          ask = false;
          continue;
        }

        this._metrics.errors++;
        const wrapped = wrapRedisError(error, { command, slot, node: node?.endpoint ? endpointId(node.endpoint) : undefined });
        wrapped.routeHistory = history;
        wrapped.retryable = false;
        this._observability.metrics.inc('command_errors_total', 1, { command });
        this._observability.record('cluster:command-error', { command, slot, routeHistory: history, error: wrapped.message });
        throw wrapped;
      }
    }

    throw new RedisTopologyError(`Redis Cluster redirect limit exceeded for ${command}.`, {
      code: 'REDIS_CLUSTER_REDIRECT_LIMIT',
      command,
      slot,
      routeHistory: history,
    });
  }

  _selectNode(slot, metadata, options = {}) {
    if (!this.topology) throw new RedisTopologyError('Redis Cluster topology is not loaded.', { code: 'REDIS_CLUSTER_TOPOLOGY_MISSING' });
    if (slot === undefined) {
      const masters = this.topology.masters();
      if (!masters.length) throw new RedisTopologyError('Redis Cluster has no known master nodes.', { code: 'REDIS_CLUSTER_MASTER_MISSING' });
      return masters[this._roundRobin++ % masters.length];
    }

    const route = this.topology.route(slot);
    if (!route) throw new RedisTopologyError(`No Redis Cluster node is mapped for slot ${slot}.`, { code: 'REDIS_CLUSTER_SLOT_UNMAPPED', slot });
    const master = this.topology.node(route.master);
    const policy = String(options.readPolicy || this.options.readPolicy || 'master').toLowerCase();
    if (!metadata?.readOnly || policy === 'master' || !route.replicas.length) return master;

    const replicas = route.replicas.map((id) => this.topology.node(id)).filter((node) => node && node.health !== 'fail');
    if (!replicas.length) return master;
    if (policy === 'prefer-replica' || policy === 'replica' || policy === 'nearest-replica' || policy === 'latency-aware') {
      return replicas[this._roundRobin++ % replicas.length];
    }
    return master;
  }

  _applyMoved(slot, endpoint) {
    const node = { id: endpointId(endpoint), endpoint, announced: endpoint, role: 'master', masterId: null, health: 'online' };
    this.topology = this.topology.withMoved(slot, node);
    this._rebuildCompatibilitySlots([slot]);
    this.scripts?.markUnloaded?.();
    this.functions?.invalidate?.();
    this.emit('topology:moved', { slot, endpoint, generation: this.topology.generation });
  }

  async pipeline(commands = undefined, options = {}) {
    if (commands === undefined) return this._pipelineBuilder(options);
    if (!Array.isArray(commands)) throw new TypeError('Redis Cluster pipeline expects an array of commands.');
    if (!this.isReady()) await this.connect();
    if (!commands.length) return [];

    const groups = new Map();
    for (let index = 0; index < commands.length; index++) {
      const args = commands[index];
      const metadata = getCommandMetadata(args);
      const slot = getCommandSlot(args, { unknown: options.unknownClusterKeys || this.options.unknownClusterKeys });
      const node = this._selectNode(slot, metadata, options);
      const id = endpointId(node.endpoint);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { node, commands: [], indexes: [] }));
      group.commands.push(args);
      group.indexes.push(index);
    }

    const results = new Array(commands.length);
    await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node, { readOnly: group.node.role === 'replica' });
      const replies = await client.pipeline(group.commands, options);
      for (let i = 0; i < replies.length; i++) results[group.indexes[i]] = replies[i];
    }));
    this._metrics.pipelines++;
    return results;
  }

  _pipelineBuilder(options = {}) {
    const commands = [];
    const target = {
      add(command) { commands.push(command); return proxy; },
      raw(command) { commands.push(command); return proxy; },
      clear() { commands.length = 0; return proxy; },
      commands() { return commands.map((command) => command.slice()); },
      length() { return commands.length; },
      exec: (execOptions = {}) => this.pipeline(commands.splice(0), { ...options, ...execOptions }),
    };
    const proxy = new Proxy(target, {
      get(object, property, receiver) {
        if (property === 'then') return undefined;
        if (property in object) return Reflect.get(object, property, receiver);
        if (typeof property === 'symbol') return undefined;
        return (...args) => { commands.push([String(property).toUpperCase(), ...args]); return proxy; };
      },
    });
    return proxy;
  }

  multi(options = {}) { return new TransactionChain(this, options); }
  transaction(options = {}) { return this.multi(options); }
  tx(options = {}) { return this.multi(options); }

  async acquireRole(role, options = {}) {
    if (role !== 'transaction' && role !== 'blocking' && role !== 'monitor' && role !== 'topology') {
      throw new RawNodeRedisError(`Unsupported Redis Cluster connection role: ${role}`, { code: 'REDIS_POOL_ROLE_INVALID' });
    }
    if (!this.isReady()) await this.connect();
    const routeKey = options.routeKey ?? options.routeBy;
    const slot = routeKey === undefined ? undefined : calculateSlot(routeKey);
    const node = this._selectNode(slot, { readOnly: false }, { readPolicy: 'master' });
    const client = await this.registry.get(node);
    return client.acquireRole(role, options);
  }

  async withRole(role, handler, options = {}) {
    const lease = await this.acquireRole(role, options);
    try { return await handler(lease.client, lease); }
    catch (error) { if (options.destroyOnError) lease.markDirty(); throw error; }
    finally { await lease.release(); }
  }

  async forEachNode(handler, options = {}) {
    if (!this.isReady()) await this.connect();
    const roles = options.roles || ['master'];
    const nodes = Array.from(this.topology.nodes.values()).filter((node) => roles.includes(node.role));
    const results = [];
    for (const node of nodes) results.push(await handler(await this.registry.get(node), node));
    return results;
  }

  async scatter(command, keys, options = {}) {
    const list = Array.isArray(keys) ? keys : [keys];
    const groups = new Map();
    for (let index = 0; index < list.length; index++) {
      const key = list[index];
      const slot = calculateSlot(key);
      const node = this._selectNode(slot, getCommandMetadata([command, key]), options);
      const id = endpointId(node.endpoint);
      let group = groups.get(id);
      if (!group) groups.set(id, (group = { node, keys: [], indexes: [] }));
      group.keys.push(key);
      group.indexes.push(index);
    }
    this._metrics.scatteredCommands++;
    return { list, groups };
  }

  async mgetAcrossSlots(keys, options = {}) {
    const { list, groups } = await this.scatter('MGET', keys, options);
    const out = new Array(list.length);
    await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node, { readOnly: group.node.role === 'replica' });
      const values = await client.sendCommand(['MGET', ...group.keys]);
      for (let i = 0; i < group.indexes.length; i++) out[group.indexes[i]] = values[i];
    }));
    return out;
  }

  async existsAcrossSlots(keys, options = {}) { return this._countAcrossSlots('EXISTS', keys, options); }
  async delAcrossSlots(keys, options = {}) { return this._countAcrossSlots('DEL', keys, options); }
  async unlinkAcrossSlots(keys, options = {}) { return this._countAcrossSlots('UNLINK', keys, options); }

  async _countAcrossSlots(command, keys, options) {
    const { groups } = await this.scatter(command, keys, options);
    const counts = await Promise.all(Array.from(groups.values(), async (group) => {
      const client = await this.registry.get(group.node);
      return Number(await client.sendCommand([command, ...group.keys])) || 0;
    }));
    return counts.reduce((sum, count) => sum + count, 0);
  }

  subscribe(channels, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).subscribe(channels, handler, options));
  }
  psubscribe(patterns, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).psubscribe(patterns, handler, options));
  }
  subscribeJSON(channels, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).subscribeJSON(channels, handler, options));
  }
  psubscribeJSON(patterns, handler, options = {}) {
    return aggregateSubscription(async () => (await this._coordinatorClient()).psubscribeJSON(patterns, handler, options));
  }
  ssubscribe(channels, handler, options = {}) {
    const list = Array.isArray(channels) ? channels : [channels];
    return aggregateSubscription(async () => {
      const groups = new Map();
      for (const channel of list) {
        const node = this._selectNode(calculateSlot(channel), { readOnly: false }, { readPolicy: 'master' });
        let values = groups.get(node.id);
        if (!values) groups.set(node.id, (values = { node, channels: [] }));
        values.channels.push(channel);
      }
      return Promise.all(Array.from(groups.values(), async (group) => (await this.registry.get(group.node)).ssubscribe(group.channels, handler, options)));
    });
  }
  ssubscribeJSON(channels, handler, options = {}) {
    const list = Array.isArray(channels) ? channels : [channels];
    return aggregateSubscription(async () => {
      const groups = new Map();
      for (const channel of list) {
        const node = this._selectNode(calculateSlot(channel), { readOnly: false }, { readPolicy: 'master' });
        let values = groups.get(node.id);
        if (!values) groups.set(node.id, (values = { node, channels: [] }));
        values.channels.push(channel);
      }
      return Promise.all(Array.from(groups.values(), async (group) => (await this.registry.get(group.node)).ssubscribeJSON(group.channels, handler, options)));
    });
  }
  publish(channel, payload, options = {}) { return this.sendCommand(['PUBLISH', channel, payload], options); }
  spublish(channel, payload, options = {}) { return this.sendCommand(['SPUBLISH', channel, payload], { ...options, routeBy: channel }); }

  namespace(prefix, options = {}) { return new RedisNamespaceClient(this, prefix, options); }
  withCodec(codec = codecs.json()) { return new RedisCodecClient(this, codec); }
  lock(name) { return this.primitives.lock(name); }
  rateLimit(name, options = {}) { return this.primitives.rateLimit(name, options); }
  idempotent(name, ttlMs, handler) { return this.primitives.idempotent(name, ttlMs, handler); }

  capabilities() {
    return {
      standalone: false,
      cluster: true,
      sentinel: false,
      protocol: this.protocol,
      resp3: this.protocol === 3,
      tls: !!this.options.tls,
      acl: !!this.options.username || !!this.options.password,
      functions: true,
      streams: true,
      scripting: true,
      pubsub: true,
      shardedPubSub: true,
      rolePools: true,
      readPolicy: this.options.readPolicy,
    };
  }

  metrics() {
    return {
      ...this._metrics,
      topology: this.topology?.snapshot() || null,
      observability: this._observability.metrics.snapshot(),
    };
  }

  snapshot() {
    return {
      status: this.status,
      ready: this.ready,
      capabilities: this.capabilities(),
      topology: this.topology?.snapshot() || null,
      registry: this.registry.snapshot(),
      metrics: this.metrics(),
    };
  }

  health() {
    const topologyAge = this.topology ? Date.now() - this.topology.createdAt : Infinity;
    const maxAge = Math.max(1_000, Number(this.options.topologyMaxAgeMs || this.options.topologyRefreshIntervalMs * 3 || 90_000));
    return {
      status: this._closed ? 'closed' : (!this.ready ? 'not_ready' : (topologyAge > maxAge ? 'degraded' : 'ok')),
      liveness: this._closed ? 'failed' : 'ok',
      readiness: this.ready ? 'ready' : 'not_ready',
      topologyAgeMs: topologyAge,
      topologyComplete: this.topology?.complete === true,
      nodes: this.registry.snapshot(),
    };
  }

  prometheus() { return this._observability.prometheus(); }
  diagnostics() {
    return {
      recent: (limit) => this._observability.flight.recent(limit),
      snapshot: () => this._observability.snapshot(),
      clear: () => this._observability.flight.clear(),
    };
  }

  async drain(options = {}) {
    await this.registry.forEach((client) => client.drain?.(options), options);
    return true;
  }

  async close(options = {}) {
    if (this._closed) return;
    this._closed = true;
    this.ready = false;
    this.status = 'closing';
    if (this._refreshTimer) clearInterval(this._refreshTimer);
    this._refreshTimer = null;
    await this.streams.stopAll?.({ timeoutMs: options.timeoutMs || 5_000 }).catch(() => {});
    this.functions?.close?.();
    await this.registry.close(options);
    this.status = 'closed';
    this.emit('close');
  }

  async quit() { return this.close({ drain: true }); }
  disconnect() { void this.close({ drain: false }); }
  destroy() { this.disconnect(); }

  async _coordinatorClient() {
    if (!this.isReady() && !this.isConnecting()) await this.connect();
    const masters = this.topology?.masters() || [];
    if (masters.length) return this.registry.get(masters[this._roundRobin++ % masters.length]);
    return this.registry.getByEndpoint(this.startupNodes[this._roundRobin++ % this.startupNodes.length], { role: 'topology' });
  }

  _rebuildCompatibilitySlots(only = null) {
    if (!this.topology) return;
    const indexes = only || Array.from({ length: 16_384 }, (_, index) => index);
    for (const slot of indexes) {
      const route = this.topology.route(slot);
      const node = route ? this.topology.node(route.master) : null;
      this.slots[slot] = node ? this.registry.peek(node) : null;
    }
  }

  _scheduleRefresh() {
    const interval = Number(this.options.topologyRefreshIntervalMs);
    if (!Number.isFinite(interval) || interval <= 0 || this._refreshTimer) return;
    this._refreshTimer = setInterval(() => {
      this.refreshTopology({ reason: 'interval' }).catch((error) => this.emit('topology:error', error));
    }, interval);
    this._refreshTimer.unref?.();
  }

  _forwardRegistryEvents() {
    this.registry.on('node:error', ({ id, args }) => this.emit('node:error', { id, error: args[0] }));
    this.registry.on('node:disconnect', (info) => this.emit('node:disconnect', info));
    this.registry.on('node:reconnecting', (info) => this.emit('node:reconnecting', info));
  }

  _emitError(error) {
    if (this.listenerCount('error')) this.emit('error', error);
  }
}

installCommandMethods(RedisCluster);
export default RedisCluster;

export { ClusterTopology };
export function createCluster(nodes, options = {}) {
  return new RedisCluster(nodes, options);
}
