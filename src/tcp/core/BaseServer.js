'use strict';

import { EventEmitter } from 'node:events';
import { normalizeTcpOptions } from '../config/TcpConfiguration.js';
import { ConnectionRegistry } from './ConnectionRegistry.js';
import { AdmissionController } from './AdmissionController.js';
import { MemoryBudget } from '../flow/MemoryBudget.js';
import { SERVER_STATE } from './ServerState.js';
import { TcpHealth } from '../observability/TcpHealth.js';
import { TcpStateError, TcpTimeoutError } from '../errors/TcpError.js';

function noopLogger() { return { debug() {}, info() {}, warn() {}, error() {} }; }
function normalizeIp(address) { if (!address) return 'unknown'; return address.startsWith('::ffff:') ? address.slice(7) : address; }
function configInput(options = {}) {
  if (options.server) return options;
  const { profile, flow, protocol, compression, workers, observability, security, ...server } = options;
  return { profile: profile || 'compat', server, ...(flow ? { flow } : {}), ...(protocol ? { protocol } : {}), ...(compression ? { compression } : {}), ...(workers ? { workers } : {}), ...(observability ? { observability } : {}), ...(security ? { security } : {}) };
}
function delay(ms, options = {}) { return new Promise((resolve) => { const timer = setTimeout(resolve, Math.max(0, ms)); if (options.unrefTimers) timer.unref?.(); }); }
async function withTimeout(promise, timeoutMs, options = {}) {
  if (!(timeoutMs > 0)) return promise;
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new TcpTimeoutError(options.message || 'TCP operation timed out', { code: options.code || 'TCP_OPERATION_TIMEOUT' })), timeoutMs); if (options.unrefTimers) timer.unref?.(); })]);
  } finally { if (timer) clearTimeout(timer); }
}

export class BaseRawNodeServer extends EventEmitter {
  constructor(skin, options = {}, internal = {}) {
    super();
    if (!skin || typeof skin.onConnection !== 'function' || typeof skin.onData !== 'function') throw new TypeError('TCP skin must implement onConnection(socket, server, ctx) and onData(socket, chunk, ctx).');
    this.tcpSkin = skin;
    this.config = normalizeTcpOptions(configInput(options));
    this.options = { ...this.config.server, logger: options.logger || this.config.server.logger || noopLogger(), allowConnection: typeof options.allowConnection === 'function' ? options.allowConnection : this.config.server.allowConnection || null, scopeFactory: typeof options.scopeFactory === 'function' ? options.scopeFactory : null, closeSkinOnClose: options.closeSkinOnClose !== false };
    this.log = this.options.logger;
    this.state = SERVER_STATE.CREATED;
    this._closing = false;
    this._listenPromise = null;
    this._closePromise = null;
    this._serverClosePromise = null;
    this._pendingSockets = new Set();
    this._registry = new ConnectionRegistry(options.connections);
    this._ctx = this._registry.contexts;
    this._connSeq = 0;
    this.memoryBudget = new MemoryBudget({ name: 'tcp-global-buffer', maxBytes: this.config.flow.maxGlobalBufferedBytes });
    this.admission = new AdmissionController({ ...this.options, allowConnection: this.options.allowConnection });
    this.healthMonitor = new TcpHealth(this);
    this.server = null;
    this.tcpSkin.attachServerResources?.({ server: this, memoryBudget: this.memoryBudget, config: this.config });
    if (internal.deferServerInitialization !== true) this._initializeServer();
  }

  _createServer() { throw new Error('Not implemented'); }

  _initializeServer() {
    if (this.server) return this.server;
    this.state = SERVER_STATE.INITIALIZING;
    const server = this._createServer();
    if (!server) throw new Error('_createServer() must return a net/tls server');
    this.server = server;
    server.on('error', (error) => { if (this.state !== SERVER_STATE.CLOSED) this.state = SERVER_STATE.FAILED; this.emit('error', error); });
    server.on('close', () => { if (this.state !== SERVER_STATE.DRAINING) this.state = SERVER_STATE.CLOSED; this.emit('close'); });
    if (this.options.maxConnections > 0) server.maxConnections = this.options.maxConnections;
    this.state = SERVER_STATE.READY;
    return server;
  }

  address() { try { return this.server?.address?.() || null; } catch { return null; } }

  listen(port = this.options.port, host = this.options.host, backlog = this.options.backlog, callback) {
    if (typeof host === 'function') { callback = host; host = this.options.host; backlog = this.options.backlog; }
    else if (typeof backlog === 'function') { callback = backlog; backlog = this.options.backlog; }
    const promise = this.listenAsync(port, host, backlog);
    if (typeof callback === 'function') promise.then(() => callback()).catch(() => {});
    return this;
  }

  listenAsync(port = this.options.port, host = this.options.host, backlog = this.options.backlog) {
    if (this.state === SERVER_STATE.LISTENING) return Promise.resolve(this.address());
    if (this._listenPromise) return this._listenPromise;
    if ([SERVER_STATE.DRAINING, SERVER_STATE.CLOSED].includes(this.state)) return Promise.reject(new TcpStateError(`Cannot listen while server is ${this.state}`, { code: 'TCP_SERVER_NOT_LISTENABLE' }));
    this._initializeServer();
    this._listenPromise = new Promise((resolve, reject) => {
      const onError = (error) => { cleanup(); this._listenPromise = null; this.state = SERVER_STATE.FAILED; reject(error); };
      const onListening = () => { cleanup(); this.state = SERVER_STATE.LISTENING; const address = this.address(); this.emit('listening', address); resolve(address); };
      const cleanup = () => { this.server.off('error', onError); this.server.off('listening', onListening); };
      this.server.once('error', onError); this.server.once('listening', onListening);
      try { this.server.listen(port, host, backlog); } catch (error) { onError(error); }
    });
    return this._listenPromise;
  }

  get connections() { return this._registry.size; }
  getConnectionContext(socket) { return this._registry.get(socket); }
  getConnectionById(id) { return this._registry.getById(id); }
  connectionsSnapshot(options) { return this._registry.snapshot(options); }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close({ graceful = true, timeoutMs = this.options.drainTimeoutMs, forceCloseTimeoutMs = this.options.forceCloseTimeoutMs } = {}) {
    if (this.state === SERVER_STATE.CLOSED) return;
    this._closing = true; this.state = SERVER_STATE.DRAINING; this.emit('draining', { connections: this.connections, graceful });
    this.tcpSkin.beginDrain?.({ server: this, timeoutMs });
    for (const socket of this._pendingSockets) { const context = this.getConnectionContext(socket); context?.abortController?.abort?.(new Error('SERVER_DRAINING')); this._safeDestroy(socket); }
    this._serverClosePromise = this._stopAccepting();

    if (graceful) {
      try { await withTimeout(Promise.resolve(this.tcpSkin.waitForIdle?.() || undefined), timeoutMs, { code: 'TCP_DRAIN_TIMEOUT', message: 'TCP drain timed out', unrefTimers: this.options.unrefTimers }); } catch (error) { this.emit('drainTimeout', error); }
    }

    for (const socket of Array.from(this._registry.sockets)) {
      if (!graceful) this._safeDestroy(socket);
      else { try { socket.end(); } catch { this._safeDestroy(socket); } }
    }

    if (graceful && this.connections > 0) {
      try { await withTimeout(this._waitForSocketsToClose(), forceCloseTimeoutMs, { code: 'TCP_FORCE_CLOSE_TIMEOUT', message: 'TCP sockets did not close in time', unrefTimers: this.options.unrefTimers }); } catch {}
    }
    for (const socket of Array.from(this._registry.sockets)) this._safeDestroy(socket);
    await this._serverClosePromise.catch((error) => { if (error?.code !== 'ERR_SERVER_NOT_RUNNING') throw error; });
    if (this.options.closeSkinOnClose) { try { await this.tcpSkin.close?.({ server: this, graceful }); } catch (error) { this.emit('skinError', error); } }
    this.admission.close();
    this.memoryBudget.release(this.memoryBudget.usedBytes);
    this.state = SERVER_STATE.CLOSED;
  }

  _stopAccepting() {
    if (!this.server?.listening) return Promise.resolve();
    return new Promise((resolve, reject) => { try { this.server.close((error) => error ? reject(error) : resolve()); } catch (error) { if (error?.code === 'ERR_SERVER_NOT_RUNNING') resolve(); else reject(error); } });
  }

  _waitForSocketsToClose() {
    if (!this.connections) return Promise.resolve();
    return new Promise((resolve) => { const poll = () => { if (!this.connections) return resolve(); delay(25, { unrefTimers: this.options.unrefTimers }).then(poll); }; poll(); });
  }

  _safeDestroy(socket, error = undefined) { try { socket.destroy(error); } catch {} }

  _buildCtx(socket) {
    const ip = normalizeIp(socket.remoteAddress); const now = Date.now(); const abortController = new AbortController(); const secure = !!socket.encrypted;
    let peer = null;
    if (secure) {
      try { const cert = socket.getPeerCertificate?.(); if (cert && Object.keys(cert).length) peer = { subjectCN: cert.subject?.CN || null, issuerCN: cert.issuer?.CN || null, fingerprint256: cert.fingerprint256 || null, valid_from: cert.valid_from || null, valid_to: cert.valid_to || null }; } catch {}
    }
    return {
      id: `${process.pid}:${++this._connSeq}`,
      ip,
      secure,
      alpnProtocol: secure ? socket.alpnProtocol || null : null,
      tlsAuthorized: secure ? socket.authorized === true : null,
      tlsAuthorizationError: secure ? socket.authorizationError || null : null,
      tlsPeer: peer,
      remoteAddress: socket.remoteAddress, remotePort: socket.remotePort,
      localAddress: socket.localAddress, localPort: socket.localPort,
      connectedAt: now, lastActiveAt: now, bytesIn: 0, bytesOut: 0,
      principal: null, tenantId: null, metadata: Object.create(null),
      abortController, signal: abortController.signal, server: this, scope: null,
    };
  }

  _reject(socket, reason, error = null) {
    const context = this.getConnectionContext(socket); this._pendingSockets.delete(socket); this._registry.remove(socket);
    this.log.warn?.('[tcp] connection rejected', { reason, connectionId: context?.id, ip: context?.ip });
    this.emit('connectionRejected', { reason, error, socket, context });
    this._safeDestroy(socket, error || undefined);
  }

  async _handleConnection(socket) {
    if (this._closing) return this._reject(socket, 'SERVER_CLOSING');
    const context = this._buildCtx(socket); this._registry.add(socket, context); this._pendingSockets.add(socket);
    let closed = false;
    const cleanup = async () => {
      if (closed) return; closed = true; this._pendingSockets.delete(socket); this._registry.remove(socket);
      context.abortController.abort(new Error('CONNECTION_CLOSED'));
      try { await context.scope?.close?.(); } catch {}
      try { await this.tcpSkin.onDisconnect?.(socket, this, context); } catch (error) { this.emit('skinError', error, socket, context); }
      this.emit('disconnect', socket, context);
    };
    socket.once('close', () => { void cleanup(); });
    socket.on('error', (error) => { this.emit('socketError', error, socket, context); try { this.tcpSkin.onSocketError?.(socket, error, this, context); } catch {} });
    socket.on('timeout', () => { this.emit('socketTimeout', socket, context); try { this.tcpSkin.onTimeout?.(socket, this, context); } catch {} this._safeDestroy(socket); });
    try { socket.setNoDelay(!!this.options.noDelay); } catch {}
    try { socket.setKeepAlive(!!this.options.keepAlive, this.options.keepAliveInitialDelay); } catch {}
    try { socket.setTimeout(Math.max(0, this.options.socketTimeoutMs)); } catch {}

    const admission = await this.admission.admit(socket, context, { closing: this._closing, totalConnections: this.connections, connectionsForIp: this._registry.countByIp(context.ip) - 1 });
    if (!admission.accepted || socket.destroyed) return this._reject(socket, admission.reason, admission.error);
    this._pendingSockets.delete(socket);
    if (this.options.scopeFactory) { try { context.scope = await this.options.scopeFactory(context); } catch (error) { return this._reject(socket, 'SCOPE_CREATION_FAILED', error); } }
    try { await this.tcpSkin.onConnection(socket, this, context); }
    catch (error) { this.emit('skinError', error, socket, context); return this._safeDestroy(socket, error); }
    if (socket.destroyed || this._closing) return;
    socket.on('data', (chunk) => this._handleData(socket, chunk));
    try { socket.resume(); } catch {}
    this.emit('connection', socket, context);
  }

  _trackBytesOut(socket, bytes) { const context = this.getConnectionContext(socket); if (context) { context.bytesOut += Number(bytes) || 0; context.lastActiveAt = Date.now(); } }

  _handleData(socket, chunk) {
    const context = this.getConnectionContext(socket); if (!context || this._closing || socket.destroyed) return;
    context.bytesIn += chunk.length; context.lastActiveAt = Date.now();
    try {
      const result = this.tcpSkin.onData(socket, chunk, context);
      if (result && typeof result.then === 'function') {
        socket.pause();
        result.then(() => { if (!this._closing && !socket.destroyed) socket.resume(); }).catch((error) => { this.emit('skinError', error, socket, context); this._safeDestroy(socket, error); });
      }
    } catch (error) { this.emit('skinError', error, socket, context); this._safeDestroy(socket, error); }
  }

  pressure() {
    const skin = this.tcpSkin.pressure?.() || null;
    return { connections: this.connections, pendingConnections: this._pendingSockets.size, memoryBudget: this.memoryBudget.snapshot(), admission: this.admission.snapshot(), skin, saturated: this.memoryBudget.maxBytes > 0 && this.memoryBudget.usedBytes >= this.memoryBudget.maxBytes || skin?.saturated === true };
  }
  health() { return this.healthMonitor.snapshot(); }
  snapshot() { return { state: this.state, address: this.address(), connections: this.connections, pressure: this.pressure(), configProfile: this.config.profile }; }
  ref() { this.server?.ref?.(); this.tcpSkin.ref?.(); return this; }
  unref() { this.server?.unref?.(); this.tcpSkin.unref?.(); return this; }
  async [Symbol.asyncDispose]() { await this.close(); }
}

export default BaseRawNodeServer;
