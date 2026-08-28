'use strict';
// src/redis/topology/ClusterNodeRegistry.js
import { EventEmitter } from 'node:events';
import { RawNodeRedis } from '../client.js';
import { RedisTopologyError } from '../public/errors.js';
import { endpointId, mapEndpoint } from './Endpoint.js';

function stripClusterOptions(options = {}) {
  const {
    driver, nodes, startupNodes, clusterNodes, cluster, sentinel, sentinels,
    master, masterName, readPolicy, mapEndpoint: _mapEndpoint, ...rest
  } = options;
  return rest;
}

export class ClusterNodeRegistry extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.mapEndpoint = options.mapEndpoint;
    this.clientFactory = options.clientFactory || ((clientOptions) => new RawNodeRedis(clientOptions));
    this.clients = new Map();
    this.metadata = new Map();
    this.closed = false;
  }

  async get(node, options = {}) {
    if (this.closed) throw new RedisTopologyError('Redis Cluster node registry is closed.', { code: 'REDIS_CLUSTER_REGISTRY_CLOSED' });
    const normalizedNode = this._normalizeNode(node, options);
    const key = endpointId(normalizedNode.endpoint);
    let client = this.clients.get(key);
    if (client && !client.isClosed?.()) return client;
    if (client) this.clients.delete(key);

    const base = stripClusterOptions(this.options.clientOptions || this.options);
    const clientOptions = {
      ...base,
      ...normalizedNode.endpoint,
      driver: 'standalone',
      autoConnect: false,
      lazyConnect: true,
      role: normalizedNode.role || options.role || 'cluster-node',
      readOnly: normalizedNode.role === 'replica' || options.readOnly === true,
      roles: {
        ...(base.roles || {}),
        enabled: base.roles?.enabled !== false,
      },
      publisher: { enabled: false },
    };

    client = this.clientFactory(clientOptions, normalizedNode);
    this.clients.set(key, client);
    this.metadata.set(key, normalizedNode);
    this._forwardEvents(client, key, normalizedNode);

    try {
      await client.connectAsync({ timeoutMs: options.connectTimeoutMs || clientOptions.connectTimeout });
    } catch (error) {
      this.clients.delete(key);
      this.metadata.delete(key);
      try { client.disconnect?.(); } catch {}
      throw new RedisTopologyError(`Failed to connect to Redis Cluster node ${key}: ${error?.message || error}`, {
        code: 'REDIS_CLUSTER_NODE_CONNECT_FAILED',
        cause: error,
        node: key,
      });
    }

    this.emit('node:ready', { id: key, node: normalizedNode, client });
    return client;
  }

  async getByEndpoint(endpoint, options = {}) {
    return this.get({ id: endpointId(endpoint), endpoint, role: options.role || 'master' }, options);
  }

  peek(nodeOrEndpoint) {
    const endpoint = nodeOrEndpoint?.endpoint || nodeOrEndpoint;
    try { return this.clients.get(endpointId(endpoint)) || null; }
    catch { return null; }
  }

  async forEach(handler, options = {}) {
    const entries = Array.from(this.clients.entries());
    const concurrency = Math.max(1, Number(options.concurrency || 8));
    const results = new Array(entries.length);
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(concurrency, entries.length || 1) }, async () => {
      while (cursor < entries.length) {
        const index = cursor++;
        const [id, client] = entries[index];
        results[index] = await handler(client, this.metadata.get(id), id);
      }
    }));
    return results;
  }

  async remove(endpoint, options = {}) {
    const key = endpointId(endpoint);
    const client = this.clients.get(key);
    if (!client) return false;
    this.clients.delete(key);
    this.metadata.delete(key);
    if (options.destroy !== false) {
      try { await client.close?.({ drain: false, timeoutMs: options.timeoutMs || 1_000 }); }
      catch { try { client.disconnect?.(); } catch {} }
    }
    this.emit('node:removed', { id: key });
    return true;
  }

  async close(options = {}) {
    if (this.closed) return;
    this.closed = true;
    const clients = Array.from(this.clients.values());
    this.clients.clear();
    this.metadata.clear();
    await Promise.allSettled(clients.map(async (client) => {
      try { await client.close?.({ drain: options.drain === true, timeoutMs: options.timeoutMs || 2_000 }); }
      catch { try { client.disconnect?.(); } catch {} }
    }));
  }

  snapshot() {
    return {
      closed: this.closed,
      size: this.clients.size,
      nodes: Array.from(this.clients.entries(), ([id, client]) => ({
        id,
        metadata: this.metadata.get(id),
        ready: client.isReady?.() === true,
        health: client.health?.() || null,
      })),
    };
  }

  _normalizeNode(node, options = {}) {
    const source = node?.endpoint ? node : { endpoint: node, role: options.role || 'master' };
    const endpoint = mapEndpoint(source.endpoint, this.mapEndpoint, {
      nodeId: source.id,
      role: source.role,
      announced: source.announced,
    });
    return { ...source, endpoint, id: source.id || endpointId(endpoint) };
  }

  _forwardEvents(client, id, node) {
    for (const event of ['error', 'disconnect', 'reconnecting', 'ready']) {
      client.on?.(event, (...args) => this.emit(`node:${event}`, { id, node, args }));
    }
  }
}

export default ClusterNodeRegistry;
