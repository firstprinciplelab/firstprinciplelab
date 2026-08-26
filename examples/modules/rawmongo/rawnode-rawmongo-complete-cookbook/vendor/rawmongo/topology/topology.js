'use strict';

import { EventEmitter } from 'node:events';
import { Deadline } from '../core/deadline.js';
import { resolveMongoUri } from '../core/uri.js';
import {
  RawMongoConfigurationError,
  RawMongoServerSelectionError,
  normalizeMongoError,
} from '../errors.js';
import { Server } from './server.js';
import { TopologyDescription, compareElectionIds, inferTopologyType } from './descriptions.js';
import { chooseServer, selectServerDescriptions } from './selector.js';

function safeEmit(emitter, event, payload) {
  if (event === 'error' && emitter.listenerCount('error') === 0) emitter.emit('topologyError', payload);
  else emitter.emit(event, payload);
}

function normalizeAddress(address, defaultPort = 27017) {
  const value = String(address || '').trim();
  if (!value) return null;
  if (value.startsWith('/')) return { host: value, port: null, socketPath: value, address: value };
  if (value.startsWith('[')) {
    const end = value.indexOf(']');
    if (end === -1) return null;
    const host = value.slice(1, end);
    const port = Number(value.slice(end + 1).replace(/^:/, '') || defaultPort);
    return { host, port, address: `[${host}]:${port}` };
  }
  const colon = value.lastIndexOf(':');
  const host = colon > -1 && value.indexOf(':') === colon ? value.slice(0, colon) : value;
  const port = colon > -1 && value.indexOf(':') === colon ? Number(value.slice(colon + 1)) : defaultPort;
  if (!host || !Number.isInteger(port)) return null;
  return { host: host.toLowerCase(), port, address: `${host.toLowerCase()}:${port}` };
}

function minFinite(values) {
  const finite = values.filter(Number.isFinite);
  return finite.length ? Math.min(...finite) : null;
}

function commonStrings(values) {
  const lists = values.filter(Array.isArray);
  if (!lists.length) return Object.freeze([]);
  const common = new Set(lists[0].map(String));
  for (const list of lists.slice(1)) {
    const current = new Set(list.map(String));
    for (const value of common) if (!current.has(value)) common.delete(value);
  }
  return Object.freeze(Array.from(common));
}

export class Topology extends EventEmitter {
  constructor(parsedUri, options = {}) {
    super();
    this.parsedUri = parsedUri;
    this.options = options;
    this.servers = new Map();
    this.description = new TopologyDescription('Unknown', new Map(), {
      heartbeatFrequencyMS: options.heartbeatFrequencyMS,
    });
    this.state = 'closed';
    this._connectPromise = null;
    this._closePromise = null;
    this._selectionWaiters = new Set();
    this._srvTimer = null;
    this._srvPolling = false;
    this._maxSetVersion = null;
    this._maxElectionId = null;
    this._processingDescription = false;
    for (const seed of parsedUri.hosts || []) this._addServer(seed);
  }

  _addServer(seed) {
    const normalized = typeof seed === 'string' ? normalizeAddress(seed) : seed;
    if (!normalized) return null;
    const address = normalized.address || normalized.socketPath || `${normalized.host}:${normalized.port}`;
    if (this.servers.has(address)) return this.servers.get(address);

    const server = new Server({ ...normalized, address }, this.options);
    this.servers.set(address, server);
    for (const event of [
      'serverOpening','serverClosed','serverHeartbeatSucceeded','serverHeartbeatFailed',
      'connectionPoolCreated','connectionPoolReady','connectionPoolCleared','connectionPoolClosed',
      'connectionCreated','connectionReady','connectionClosed','connectionCheckedOut','connectionCheckedIn',
      'connectionCheckoutQueued','connectionBackpressure','connectionWriteQueued',
    ]) server.on(event, (payload) => this.emit(event, payload));
    server.on('serverDescriptionChanged', (payload) => this._onServerDescriptionChanged(server, payload));
    server.on('error', (error) => safeEmit(this, 'error', error));
    server.on('serverError', (error) => this.emit('serverError', error));
    return server;
  }

  async _removeServer(address, reason = 'topologyChange') {
    const server = this.servers.get(address);
    if (!server) return;
    this.servers.delete(address);
    await server.close().catch(() => {});
    this.emit('serverRemoved', { address, reason });
  }

  _onServerDescriptionChanged(server, payload) {
    if (this._processingDescription) {
      this._refreshDescription();
      this.emit('serverDescriptionChanged', payload);
      return;
    }
    this._processingDescription = true;
    try {
      let description = server.description;
      const expectedSetName = this.options.replicaSet || this.parsedUri.options.replicaSet || null;
      if (expectedSetName && description.setName && description.setName !== expectedSetName) {
        const error = new RawMongoConfigurationError(
          `MongoDB server ${server.address} belongs to replica set '${description.setName}', expected '${expectedSetName}'.`,
          { server: server.address },
        );
        server.invalidate(error, { clearPool: true, phase: 'serverDiscovery' });
        description = server.description;
      }

      if (description.type === 'RSPrimary') {
        const setVersion = description.setVersion;
        const electionId = description.electionId;
        const olderSetVersion = this._maxSetVersion != null && setVersion != null && setVersion < this._maxSetVersion;
        const sameSetOlderElection = this._maxSetVersion != null && setVersion === this._maxSetVersion
          && compareElectionIds(electionId, this._maxElectionId) < 0;
        if (olderSetVersion || sameSetOlderElection) {
          server.invalidate(new RawMongoServerSelectionError(`Ignoring stale primary ${server.address}`, {
            server: server.address,
            details: { setVersion, electionId: electionId ? String(electionId) : null },
          }), { clearPool: false, phase: 'serverDiscovery' });
          description = server.description;
        } else {
          if (setVersion != null && (this._maxSetVersion == null || setVersion > this._maxSetVersion)) {
            this._maxSetVersion = setVersion;
            this._maxElectionId = electionId;
          } else if (setVersion === this._maxSetVersion && compareElectionIds(electionId, this._maxElectionId) > 0) {
            this._maxElectionId = electionId;
          }
          for (const [address, other] of this.servers) {
            if (address !== server.address && other.description.type === 'RSPrimary') {
              other.invalidate(new RawMongoServerSelectionError(`Primary changed to ${server.address}`, {
                server: address,
              }), { clearPool: false, phase: 'serverDiscovery' });
            }
          }
        }
      }

      this._discoverFromDescription(server.description);
      this._refreshDescription();
      this.emit('serverDescriptionChanged', payload);
    } finally {
      this._processingDescription = false;
    }
  }

  _discoverFromDescription(description) {
    if (!description?.setName || this.options.directConnection === true || this.options.loadBalanced === true) return;
    const discovered = description.allHosts();
    for (const address of discovered) {
      const server = this._addServer(address);
      if (server && this.state === 'connected' && server.state === 'closed') {
        server.connect().catch((error) => safeEmit(this, 'error', error));
      }
    }

    // A primary's host list is authoritative for replica-set membership.
    if (description.type === 'RSPrimary' && discovered.length) {
      const members = new Set(discovered);
      for (const address of this.servers.keys()) {
        if (!members.has(address) && address !== description.address) {
          void this._removeServer(address, 'replicaSetMembership');
        }
      }
    }
  }

  connect(options = {}) {
    if (this.state === 'connected') return Promise.resolve(this);
    if (this._connectPromise) return this._connectPromise;
    this.state = 'connecting';
    this.emit('topologyOpening', { seeds: Array.from(this.servers.keys()) });

    this._connectPromise = (async () => {
      const results = await Promise.allSettled(Array.from(this.servers.values(), (server) => server.connect(options)));
      if (!results.some((result) => result.status === 'fulfilled')) {
        const first = results.find((result) => result.status === 'rejected');
        throw new RawMongoServerSelectionError('Could not connect to any MongoDB seed', {
          cause: first?.reason,
          details: { seeds: Array.from(this.servers.keys()) },
        });
      }
      this.state = 'connected';
      this._refreshDescription();
      if (!this.description.compatible && this.options.strict) {
        throw new RawMongoConfigurationError(this.description.compatibilityError || 'MongoDB deployment is wire-version incompatible.');
      }
      this._scheduleSrvPolling();
      this.emit('topologyReady', this.snapshot());
      return this;
    })().catch((error) => {
      this.state = 'failed';
      this._connectPromise = null;
      throw normalizeMongoError(error, { phase: 'topologyConnect', retryable: true });
    });
    this._connectPromise.catch(() => {});
    return this._connectPromise;
  }

  _refreshDescription() {
    const descriptions = new Map(Array.from(this.servers, ([address, server]) => [address, server.description]));
    const combinedOptions = { ...this.parsedUri.options, ...this.options };
    const type = inferTopologyType(descriptions, combinedOptions);
    const dataBearing = Array.from(descriptions.values()).filter((server) => server.isDataBearing);
    const selectable = dataBearing.filter((server) => server.selectable);

    let logicalSessionTimeoutMinutes = null;
    if (dataBearing.length && dataBearing.every((server) => server.logicalSessionTimeoutMinutes != null)) {
      logicalSessionTimeoutMinutes = minFinite(dataBearing.map((server) => Number(server.logicalSessionTimeoutMinutes)));
    }
    const commonWireVersion = selectable.length ? minFinite(selectable.map((server) => server.maxWireVersion)) : null;

    const supportedMin = Number(this.options.minWireVersion ?? 6);
    const supportedMax = Number(this.options.maxWireVersion ?? 25);
    let compatible = true;
    let compatibilityError = null;
    for (const server of selectable) {
      if (server.maxWireVersion < supportedMin) {
        compatible = false;
        compatibilityError = `MongoDB server ${server.address} has maxWireVersion ${server.maxWireVersion}; RawMongo requires at least ${supportedMin}.`;
        break;
      }
      if (server.minWireVersion > supportedMax) {
        compatible = false;
        compatibilityError = `MongoDB server ${server.address} requires wire version ${server.minWireVersion}; RawMongo supports up to ${supportedMax}.`;
        break;
      }
    }

    const previous = this.description;
    this.description = new TopologyDescription(type, descriptions, {
      setName: combinedOptions.replicaSet || selectable.find((server) => server.setName)?.setName || null,
      logicalSessionTimeoutMinutes,
      commonWireVersion,
      heartbeatFrequencyMS: this.options.heartbeatFrequencyMS,
      compatible,
      compatibilityError,
      maxSetVersion: this._maxSetVersion,
      maxElectionId: this._maxElectionId,
    });
    this.emit('topologyDescriptionChanged', { previousDescription: previous, newDescription: this.description });
    for (const waiter of this._selectionWaiters) waiter();
  }

  async selectServer(operationContext, options = {}) {
    const pinned = operationContext.session?.pinnedServer || options.server || options.pinnedServer;
    if (pinned) {
      const address = typeof pinned === 'string' ? pinned : pinned.address;
      const server = this.servers.get(address);
      if (server && (operationContext.session?.pinnedConnection || server.description.selectable)) return server;
    }

    if (!this.description.compatible) {
      throw new RawMongoServerSelectionError(this.description.compatibilityError || 'MongoDB topology is wire-version incompatible.', {
        operationId: operationContext.operationId,
        details: this.description.toJSON(),
        retryable: false,
      });
    }

    const operationDeadline = operationContext.deadline instanceof Deadline
      ? operationContext.deadline
      : Deadline.from(operationContext, this.options.timeoutMS || 0);
    const selectionTimeoutMS = options.serverSelectionTimeoutMS
      ?? operationContext.serverSelectionTimeoutMS
      ?? this.options.serverSelectionTimeoutMS
      ?? 30_000;
    const deadline = operationDeadline.cap(selectionTimeoutMS, { operationId: operationContext.operationId });
    const started = Date.now();
    this.emit('serverSelectionStarted', {
      operationId: operationContext.operationId,
      commandName: operationContext.commandName,
      topology: this.description.toJSON(),
    });

    while (true) {
      deadline.throwIfExpired('serverSelection', this.description.toJSON());
      let candidates;
      try { candidates = selectServerDescriptions(this.description, operationContext, this.options); }
      catch (error) {
        throw normalizeMongoError(error, { operationId: operationContext.operationId, phase: 'serverSelection', retryable: false });
      }
      const description = chooseServer(candidates, { random: this.options.randomServerSelection !== false });
      if (description) {
        const server = this.servers.get(description.address);
        if (server) {
          operationContext.selectedServer = description.address;
          this.emit('serverSelectionSucceeded', {
            operationId: operationContext.operationId,
            commandName: operationContext.commandName,
            server: description.address,
            durationMS: Date.now() - started,
          });
          return server;
        }
      }

      for (const server of this.servers.values()) server.requestCheck();
      const remaining = deadline.remainingMS();
      if (deadline.finite && remaining <= 0) break;
      await this._waitForDescription(Math.min(remaining || 100, 100), deadline);
    }

    const error = new RawMongoServerSelectionError(`No suitable MongoDB server found for ${operationContext.commandName}`, {
      operationId: operationContext.operationId,
      details: this.description.toJSON(),
    });
    this.emit('serverSelectionFailed', {
      operationId: operationContext.operationId,
      commandName: operationContext.commandName,
      durationMS: Date.now() - started,
      error,
    });
    throw error;
  }

  _waitForDescription(ms, deadline) {
    return new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      const finish = (fn, value) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        this._selectionWaiters.delete(onChange);
        deadline.signal?.removeEventListener?.('abort', onAbort);
        fn(value);
      };
      const onChange = () => finish(resolve);
      const onAbort = () => finish(reject, normalizeMongoError(new Error('Server selection aborted'), {
        phase: 'serverSelection',
        delivery: 'notAdmitted',
      }));
      timer = setTimeout(() => finish(resolve), Math.max(1, Number(ms) || 1));
      timer.unref?.();
      this._selectionWaiters.add(onChange);
      deadline.signal?.addEventListener?.('abort', onAbort, { once: true });
    });
  }

  async acquire(operationContext, options = {}) {
    const session = operationContext.session;
    if (session?.pinnedConnection) {
      if (!session.pinnedConnection.isDestroyed) {
        return {
          server: session.pinnedServer,
          connection: session.pinnedConnection,
          pool: session.pinnedPool,
          pinned: true,
        };
      }
      session.unpin?.();
    }
    const server = await this.selectServer(operationContext, options);
    const connection = await server.acquire(operationContext.deadline.phaseOptions('poolCheckout', options));
    return { server, connection, pool: server.pool, pinned: false };
  }

  release(handle) {
    if (!handle || handle.pinned) return;
    handle.server?.release?.(handle.connection);
  }

  clearServer(address, error) {
    const key = typeof address === 'string' ? address : address?.address;
    const server = this.servers.get(key);
    if (!server) return;
    server.clear(error);
    server.requestCheck();
  }

  async refreshSeeds(seeds = []) {
    const desired = new Set();
    for (const raw of seeds) {
      const seed = typeof raw === 'string' ? normalizeAddress(raw) : raw;
      if (!seed) continue;
      const address = seed.address || seed.socketPath || `${seed.host}:${seed.port}`;
      desired.add(address);
      const server = this._addServer({ ...seed, address });
      if (this.state === 'connected' && server?.state === 'closed') {
        server.connect().catch((error) => safeEmit(this, 'error', error));
      }
    }
    if (this.parsedUri.isSrv) {
      for (const address of Array.from(this.servers.keys())) {
        if (!desired.has(address)) await this._removeServer(address, 'srvPolling');
      }
    }
    this._refreshDescription();
  }

  _scheduleSrvPolling() {
    if (!this.parsedUri.isSrv || this.options.srvPolling === false || this.state !== 'connected') return;
    if (this._srvTimer) clearTimeout(this._srvTimer);
    const seconds = Math.max(60, Number(this.parsedUri.srvMinTTL || 60));
    this._srvTimer = setTimeout(() => this._pollSrv(), seconds * 1000);
    this._srvTimer.unref?.();
  }

  async _pollSrv() {
    if (this._srvPolling || this.state !== 'connected') return;
    this._srvPolling = true;
    try {
      const resolved = await resolveMongoUri(this.parsedUri.original, {
        strict: this.options.strict,
        srvMaxHosts: this.options.srvMaxHosts,
        srvServiceName: this.options.srvServiceName,
      });
      this.parsedUri = resolved;
      await this.refreshSeeds(resolved.hosts);
      this.emit('srvRecordDiscovery', { hosts: resolved.hosts, ttl: resolved.srvMinTTL });
    } catch (error) {
      safeEmit(this, 'error', normalizeMongoError(error, { phase: 'srvPolling', retryable: true }));
    } finally {
      this._srvPolling = false;
      this._scheduleSrvPolling();
    }
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    if (this.state === 'closed') return Promise.resolve(this.snapshot());
    this.state = 'closing';
    if (this._srvTimer) clearTimeout(this._srvTimer);
    this._srvTimer = null;
    this._closePromise = (async () => {
      await Promise.allSettled(Array.from(this.servers.values(), (server) => server.close(options)));
      this.state = 'closed';
      for (const waiter of this._selectionWaiters) waiter();
      this._selectionWaiters.clear();
      const snapshot = this.snapshot();
      this.emit('topologyClosed', snapshot);
      return snapshot;
    })();
    return this._closePromise;
  }

  snapshot() {
    return Object.freeze({
      state: this.state,
      description: this.description.toJSON(),
      servers: Array.from(this.servers.values(), (server) => server.snapshot()),
      srv: this.parsedUri.isSrv ? { host: this.parsedUri.srvHost, ttl: this.parsedUri.srvMinTTL } : null,
    });
  }

  capabilities() {
    const servers = Array.from(this.description.servers.values()).filter((server) => server.selectable);
    const maxBsonObjectSize = minFinite(servers.map((server) => server.maxBsonObjectSize));
    const maxMessageSizeBytes = minFinite(servers.map((server) => server.maxMessageSizeBytes));
    const maxWriteBatchSize = minFinite(servers.map((server) => server.maxWriteBatchSize));
    const sessions = this.description.logicalSessionTimeoutMinutes != null;
    const wire = this.description.commonWireVersion ?? 0;
    const transactions = sessions && wire >= 7 && ['ReplicaSetWithPrimary', 'ReplicaSetNoPrimary', 'Sharded', 'LoadBalanced'].includes(this.description.type);
    const retryableWrites = sessions && wire >= 6 && ['ReplicaSetWithPrimary', 'ReplicaSetNoPrimary', 'Sharded', 'LoadBalanced'].includes(this.description.type);
    const distributed = ['ReplicaSetWithPrimary', 'ReplicaSetNoPrimary', 'Sharded', 'LoadBalanced'].includes(this.description.type);
    const serverCompressors = commonStrings(servers.map((server) => server.compression));
    return Object.freeze({
      topologyType: this.description.type,
      commonWireVersion: this.description.commonWireVersion,
      logicalSessionTimeoutMinutes: this.description.logicalSessionTimeoutMinutes,
      compatible: this.description.compatible,
      sessions,
      transactions,
      retryableReads: wire >= 6,
      retryableWrites,
      changeStreams: wire >= 6 && distributed,
      snapshotReads: sessions && wire >= 13,
      stableApi: wire >= 13,
      timeSeriesCollections: wire >= 13,
      loadBalanced: this.description.type === 'LoadBalanced',
      serverCompressors,
      driverCompression: false,
      maxBsonObjectSize,
      maxMessageSizeBytes,
      maxWriteBatchSize,
      serviceId: servers.find((server) => server.serviceId)?.serviceId || null,
    });
  }

  /** Apply credential/TLS/socket settings to every current and future server. */
  updateConnectionOptions(patch = {}, options = {}) {
    this.options = {
      ...this.options,
      ...patch,
      ...(patch.tlsOptions
        ? { tlsOptions: { ...(this.options.tlsOptions || {}), ...patch.tlsOptions } }
        : {}),
    };
    for (const server of this.servers.values()) server.updateConnectionOptions(patch, options);
    this.emit('topologyConfigurationChanged', {
      reason: options.reason || 'connectionOptions',
      servers: this.servers.size,
      cleared: options.clear !== false,
    });
    return this;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export class SingleTopologyAdapter extends Topology {}
