'use strict';

import { readFile } from 'node:fs/promises';
import RawNodeServer from '../core/Server.js';
import SecureRawNodeServer from '../core/SecureServer.js';
import HybridServer from '../core/HybridServer.js';
import SecureHybridServer from '../core/SecureHybridServer.js';
import SocketSkin from '../skins/socket/Protocol.js';
import ExpressSkin from '../skins/express/index.js';
import TcpClient from '../client/index.js';
import SecureTcpClient from '../client/SecureTcpClient.js';
import RpcClient from '../client/RpcClient.js';
import { normalizeTcpOptions } from '../config/TcpConfiguration.js';
import { TcpConfigurationError, TcpStateError } from '../errors/TcpError.js';

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);
function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) && !Buffer.isBuffer(value); }
function deepMerge(left, right) {
  if (!isObject(right)) return right === undefined ? left : right;
  const output = { ...(isObject(left) ? left : {}) };
  for (const [key, value] of Object.entries(right)) {
    if (BLOCKED.has(key) || value === undefined) continue;
    output[key] = isObject(value) ? deepMerge(output[key], value) : value;
  }
  return output;
}
function isInlineMaterial(value) { return typeof value !== 'string' || value.includes('-----BEGIN'); }
async function loadMaterial(value) { if (!value || isInlineMaterial(value)) return value; return readFile(value); }

export async function loadTlsOptions(config = {}) {
  const output = { ...(config || {}) };
  for (const key of ['key', 'cert', 'pfx']) if (output[key]) output[key] = await loadMaterial(output[key]);
  if (Array.isArray(output.ca)) output.ca = await Promise.all(output.ca.map(loadMaterial));
  else if (output.ca) output.ca = await loadMaterial(output.ca);
  return output;
}

export class TcpManager {
  constructor(config = {}, dependencies = {}) {
    this.config = config || {};
    this.dependencies = dependencies;
    this.defaultName = this.config.default || 'default';
    this._skins = new Map();
    this._routers = new Map();
    this._servers = new Map();
    this._clients = new Map();
    this._prepared = new Map();
    this._preparePromises = new Map();
    this._closePromise = null;
    this.closed = false;
  }

  names() { return Object.keys(this.config.connections || { default: this.config }); }

  _rawConnectionConfig(name = this.defaultName) {
    const named = this.config.connections?.[name] || (name === 'default' ? this.config : null);
    if (!named) throw new TcpConfigurationError(`TCP connection [${name}] is not configured`, { code: 'TCP_CONNECTION_NOT_CONFIGURED', meta: { name } });
    return named;
  }

  connectionConfig(name = this.defaultName, overrides = {}) {
    const base = !Object.keys(overrides).length && this._prepared.has(name) ? this._prepared.get(name) : this._rawConnectionConfig(name);
    return deepMerge(base, overrides);
  }

  prepare(name = this.defaultName, overrides = {}) {
    const cacheable = !Object.keys(overrides).length;
    if (cacheable && this._prepared.has(name)) return Promise.resolve(this._prepared.get(name));
    if (cacheable && this._preparePromises.has(name)) return this._preparePromises.get(name);
    const operation = (async () => {
      const raw = deepMerge(this._rawConnectionConfig(name), overrides);
      const type = raw.type || raw.driver || 'server';
      const clientType = raw.client?.type || raw.clientType || 'tcp';
      if (['secure', 'tls', 'secure-hybrid'].includes(type)) raw.tls = await loadTlsOptions(raw.tls || raw.tlsOptions || {});
      if (['secure', 'tls'].includes(clientType)) {
        raw.client = { ...(raw.client || {}), tls: await loadTlsOptions(raw.client?.tls || raw.tls || raw.tlsOptions || {}) };
      }
      if (cacheable) this._prepared.set(name, raw);
      return raw;
    })().finally(() => { if (cacheable) this._preparePromises.delete(name); });
    if (cacheable) this._preparePromises.set(name, operation);
    return operation;
  }

  addConnection(name, config, options = {}) {
    if (this.closed) throw new TcpStateError('TCP manager is closed', { code: 'TCP_MANAGER_CLOSED' });
    const key = String(name);
    if (!this.config.connections) {
      const defaultConfig = { ...this.config };
      delete defaultConfig.connections;
      this.config.connections = { default: defaultConfig };
    }
    if (this.config.connections[key] && options.replace !== true) throw new TcpConfigurationError(`TCP connection [${key}] already exists`, { code: 'TCP_CONNECTION_DUPLICATE' });
    this.config.connections[key] = config;
    this._prepared.delete(key);
    return this;
  }

  async removeConnection(name, options = {}) {
    const key = String(name);
    const resources = [this._clients.get(key), this._servers.get(key), this._skins.get(key), this._routers.get(key)].filter(Boolean);
    if (options.close !== false) await Promise.allSettled(Array.from(new Set(resources), (resource) => resource.close?.({ graceful: true })));
    this._clients.delete(key); this._servers.delete(key); this._skins.delete(key); this._routers.delete(key); this._prepared.delete(key); this._preparePromises.delete(key);
    if (this.config.connections && options.removeConfig !== false) delete this.config.connections[key];
    return resources.length > 0;
  }

  async reload(name = this.defaultName) {
    await this.removeConnection(name, { close: true, removeConfig: false });
    this._prepared.delete(name);
    await this.prepare(name);
    return this;
  }

  skin(name = this.defaultName, overrides = {}) {
    if (!Object.keys(overrides).length && this._skins.has(name)) return this._skins.get(name);
    const raw = this.connectionConfig(name, overrides);
    const normalized = normalizeTcpOptions(raw);
    const skin = raw.skinInstance || new SocketSkin({ ...normalized, ...(raw.skin || raw.io || {}), container: this.dependencies.container, logger: raw.logger || this.dependencies.logger });
    if (!Object.keys(overrides).length) this._skins.set(name, skin);
    return skin;
  }

  router(name = this.defaultName, overrides = {}) {
    if (!Object.keys(overrides).length && this._routers.has(name)) return this._routers.get(name);
    const raw = this.connectionConfig(name, overrides);
    const router = raw.routerInstance || new ExpressSkin({ ...normalizeTcpOptions(raw), ...(raw.router || raw.express || {}), container: this.dependencies.container, logger: raw.logger || this.dependencies.logger });
    if (!Object.keys(overrides).length) this._routers.set(name, router);
    return router;
  }

  server(name = this.defaultName, overrides = {}) {
    if (this.closed) throw new TcpStateError('TCP manager is closed', { code: 'TCP_MANAGER_CLOSED' });
    if (!Object.keys(overrides).length && this._servers.has(name)) return this._servers.get(name);
    const raw = this.connectionConfig(name, overrides);
    const type = raw.type || raw.driver || 'server';
    const skin = raw.skin === 'express' ? this.router(name, overrides) : this.skin(name, overrides);
    let server;
    if (type === 'secure' || type === 'tls') server = new SecureRawNodeServer(skin, raw.tls || {}, raw);
    else if (type === 'hybrid') server = new HybridServer(skin, raw.httpApp || this.dependencies.httpApp, raw.udpApp || this.dependencies.udpApp, raw);
    else if (type === 'secure-hybrid') server = new SecureHybridServer(skin, raw.httpApp || this.dependencies.httpApp, raw.udpApp || this.dependencies.udpApp, raw.tls || {}, raw);
    else server = new RawNodeServer(skin, raw);
    if (!Object.keys(overrides).length) this._servers.set(name, server);
    return server;
  }

  client(name = this.defaultName, overrides = {}) {
    if (this.closed) throw new TcpStateError('TCP manager is closed', { code: 'TCP_MANAGER_CLOSED' });
    if (!Object.keys(overrides).length && this._clients.has(name)) return this._clients.get(name);
    const raw = this.connectionConfig(name, overrides);
    const host = raw.host || '127.0.0.1';
    const port = Number(raw.port || 0);
    const type = raw.client?.type || raw.clientType || 'tcp';
    const options = { ...raw, ...(raw.client || {}), tls: raw.client?.tls || raw.tls };
    let client;
    if (type === 'secure' || type === 'tls') client = new SecureTcpClient(host, port, options);
    else if (type === 'rpc') client = new RpcClient(host, port, options);
    else client = new TcpClient(host, port, options);
    if (!Object.keys(overrides).length) this._clients.set(name, client);
    return client;
  }

  async listen(name = this.defaultName, overrides = {}) {
    if (!Object.keys(overrides).length) await this.prepare(name);
    else {
      const prepared = await this.prepare(name, overrides);
      const server = this.server(name, prepared);
      await server.listenAsync(prepared.port, prepared.host, prepared.backlog);
      return server;
    }
    const server = this.server(name);
    const raw = this.connectionConfig(name);
    await server.listenAsync(raw.port, raw.host, raw.backlog);
    return server;
  }

  async connect(name = this.defaultName, overrides = {}) {
    if (!Object.keys(overrides).length) await this.prepare(name);
    else {
      const prepared = await this.prepare(name, overrides);
      const client = this.client(name, prepared);
      await client.connectAsync();
      return client;
    }
    const client = this.client(name);
    await client.connectAsync();
    return client;
  }

  get(name = this.defaultName) { return this.server(name); }
  to(room, name = this.defaultName) { return this.skin(name).to(room); }
  broadcast(event, data, name = this.defaultName) { return this.skin(name).broadcast(event, data); }
  connection(id, name = this.defaultName) { return this.skin(name).getSocket(id); }

  health() {
    return {
      default: this.defaultName,
      closed: this.closed,
      servers: Object.fromEntries(Array.from(this._servers, ([name, server]) => [name, server.health?.() || null])),
      clients: Object.fromEntries(Array.from(this._clients, ([name, client]) => [name, client.health?.() || null])),
    };
  }

  snapshot() {
    return {
      default: this.defaultName,
      closed: this.closed,
      configured: this.names(),
      prepared: Array.from(this._prepared.keys()),
      servers: Object.fromEntries(Array.from(this._servers, ([name, server]) => [name, { address: server.address?.(), state: server.state, pressure: server.pressure?.() }])),
      clients: Object.fromEntries(Array.from(this._clients, ([name, client]) => [name, client.snapshot?.()])),
    };
  }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      this.closed = true;
      const resources = new Set([...this._clients.values(), ...this._servers.values(), ...this._skins.values(), ...this._routers.values()]);
      await Promise.allSettled(Array.from(resources, (resource) => resource?.close?.({ graceful: true, ...options })));
      this._clients.clear(); this._servers.clear(); this._skins.clear(); this._routers.clear(); this._prepared.clear(); this._preparePromises.clear();
    })();
    return this._closePromise;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}

export default TcpManager;
