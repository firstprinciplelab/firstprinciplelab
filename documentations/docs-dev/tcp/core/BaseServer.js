'use strict';

// src/submodules/tcp/core/BaseServer.js
import { EventEmitter } from 'node:events';

function noopLogger() {
  return {
    debug() {},
    info() {},
    warn() {},
    error() {}
  };
}

function normalizeIp(addr) {
  if (!addr) return 'unknown';
  // ::ffff:127.0.0.1 -> 127.0.0.1
  if (addr.startsWith('::ffff:')) return addr.slice(7);
  return addr;
}

export class BaseRawNodeServer extends EventEmitter {
  constructor(skin, options = {}) {
    super();

    if (!skin || typeof skin.onConnection !== 'function' || typeof skin.onData !== 'function') {
      throw new TypeError('TCP skin must implement onConnection(socket, server, ctx) and onData(socket, chunk, ctx).');
    }

    this.tcpSkin = skin;

    this.options = {
      host: options.host || '0.0.0.0',
      port: options.port || 0,
      backlog: options.backlog ?? 511,

      // net/tls createServer options
      pauseOnConnect: options.pauseOnConnect !== false, // default true (safer)
      allowHalfOpen: !!options.allowHalfOpen,

      // socket tuning
      noDelay: options.noDelay !== false,
      keepAlive: options.keepAlive !== false,
      keepAliveInitialDelay: options.keepAliveInitialDelay ?? 30_000,
      socketTimeoutMs: options.socketTimeoutMs ?? 120_000,

      // protection
      maxConnections: options.maxConnections ?? 0, // 0 = unlimited
      maxConnectionsPerIP: options.maxConnectionsPerIP ?? 0,
      maxNewConnectionsPerIPPerWindow: options.maxNewConnectionsPerIPPerWindow ?? 0,
      newConnectionWindowMs: options.newConnectionWindowMs ?? 1000,

      // app-level hook
      allowConnection: typeof options.allowConnection === 'function' ? options.allowConnection : null,

      logger: options.logger || noopLogger()
    };

    this.log = this.options.logger;

    this._closing = false;
    this._sockets = new Set();
    this._ctx = new WeakMap();

    this._ipCounts = new Map(); // ip -> active connections
    this._ipNewConn = new Map(); // ip -> { ts, count }

    this._connSeq = 0;

    this.server = this._createServer();
    if (!this.server) throw new Error('_createServer() must return a net/tls server');

    this.server.on('error', (err) => this.emit('error', err));
    this.server.on('close', () => this.emit('close'));

    if (this.options.maxConnections > 0) {
      this.server.maxConnections = this.options.maxConnections;
    }
  }

  // Implement in derived
  _createServer() {
    throw new Error('Not implemented');
  }

  address() {
    return this.server.address ? this.server.address() : null;
  }

  listen(port = this.options.port, host = this.options.host, backlog = this.options.backlog, cb) {
    // Support common Node listen signatures
    if (typeof host === 'function') {
      cb = host; host = this.options.host; backlog = this.options.backlog;
    } else if (typeof backlog === 'function') {
      cb = backlog; backlog = this.options.backlog;
    }

    this.server.listen(port, host, backlog, cb);
    return this;
  }

  listenAsync(port = this.options.port, host = this.options.host, backlog = this.options.backlog) {
    return new Promise((resolve, reject) => {
      const onErr = (e) => {
        cleanup();
        reject(e);
      };
      const onOk = () => {
        cleanup();
        resolve(this.address());
      };
      const cleanup = () => {
        try { this.server.off('error', onErr); } catch {}
      };

      this.server.once('error', onErr);
      this.server.listen(port, host, backlog, onOk);
    });
  }

  get connections() {
    return this._sockets.size;
  }

  getConnectionContext(socket) {
    return this._ctx.get(socket) || null;
  }

  async close({ graceful = true, timeoutMs = 10_000 } = {}) {
    if (this._closing) return;
    this._closing = true;

    // Stop accepting new connections
    const serverClose = new Promise((resolve, reject) => {
      this.server.close((err) => (err ? reject(err) : resolve()));
    });

    if (!graceful) {
      for (const s of this._sockets) this._safeDestroy(s);
      await serverClose;
      return;
    }

    // Ask sockets to end
    for (const s of this._sockets) {
      try { s.end(); } catch {}
    }

    // Wait until sockets drain or timeout
    await Promise.race([
      this._waitForSocketsToClose(),
      new Promise((r) => setTimeout(r, timeoutMs))
    ]);

    // Force-close any remaining
    for (const s of this._sockets) this._safeDestroy(s);

    await serverClose;
  }

  _waitForSocketsToClose() {
    if (this._sockets.size === 0) return Promise.resolve();
    return new Promise((resolve) => {
      const tick = () => {
        if (this._sockets.size === 0) return resolve();
        setTimeout(tick, 25);
      };
      tick();
    });
  }

  _safeDestroy(socket) {
    try { socket.destroy(); } catch {}
  }

  _buildCtx(socket) {
    const ip = normalizeIp(socket.remoteAddress);
    const id = `${process.pid}:${++this._connSeq}`;
    const now = Date.now();

    return {
      id,
      ip,
      secure: !!socket.encrypted,
      remoteAddress: socket.remoteAddress,
      remotePort: socket.remotePort,
      localAddress: socket.localAddress,
      localPort: socket.localPort,
      connectedAt: now,
      lastActiveAt: now,
      bytesIn: 0,
      bytesOut: 0
    };
  }

  _reject(socket, reason) {
    this.log.warn?.(`[tcp] reject connection: ${reason}`);
    this._safeDestroy(socket);
  }

  _rateLimitOk(ip) {
    const max = this.options.maxNewConnectionsPerIPPerWindow;
    if (!max || max <= 0) return true;

    const win = this.options.newConnectionWindowMs;
    const now = Date.now();

    const entry = this._ipNewConn.get(ip);
    if (!entry || (now - entry.ts) > win) {
      this._ipNewConn.set(ip, { ts: now, count: 1 });
      return true;
    }

    entry.count++;
    return entry.count <= max;
  }

  async _handleConnection(socket) {
    if (this._closing) return this._reject(socket, 'SERVER_CLOSING');

    const ctx = this._buildCtx(socket);
    this._ctx.set(socket, ctx);

    const ip = ctx.ip;

    // maxConnectionsPerIP
    if (this.options.maxConnectionsPerIP > 0) {
      const current = this._ipCounts.get(ip) || 0;
      if (current >= this.options.maxConnectionsPerIP) {
        return this._reject(socket, 'MAX_CONNECTIONS_PER_IP');
      }
    }

    // new-connection rate limit per IP
    if (!this._rateLimitOk(ip)) {
      return this._reject(socket, 'CONNECTION_RATE_LIMIT');
    }

    // Track active sockets
    this._sockets.add(socket);
    this._ipCounts.set(ip, (this._ipCounts.get(ip) || 0) + 1);

    // Socket tuning
    try { socket.setNoDelay(!!this.options.noDelay); } catch {}
    try { socket.setKeepAlive(!!this.options.keepAlive, this.options.keepAliveInitialDelay); } catch {}
    try { socket.setTimeout(this.options.socketTimeoutMs); } catch {}

    socket.on('data', (chunk) => this._handleData(socket, chunk));
    socket.on('timeout', () => {
      this.log.warn?.(`[tcp] socket timeout: ${ctx.id} ${ctx.ip}`);
      try { this.tcpSkin.onTimeout?.(socket, this, ctx); } catch {}
      this._safeDestroy(socket);
    });

    socket.on('error', (err) => {
      this.emit('socketError', err, socket, ctx);
      try { this.tcpSkin.onSocketError?.(socket, err, this, ctx); } catch {}
    });

    socket.on('close', () => {
      this._sockets.delete(socket);

      const ipNow = ctx.ip;
      const c = (this._ipCounts.get(ipNow) || 1) - 1;
      if (c <= 0) this._ipCounts.delete(ipNow);
      else this._ipCounts.set(ipNow, c);

      try { this.tcpSkin.onDisconnect?.(socket, this, ctx); } catch {}
      this.emit('disconnect', socket, ctx);
    });

    // Allow app-level allowConnection hook
    if (this.options.allowConnection) {
      let ok = false;
      try {
        ok = await this.options.allowConnection(socket, this, ctx);
      } catch (e) {
        ok = false;
      }
      if (!ok) {
        return this._reject(socket, 'ALLOW_CONNECTION_DENIED');
      }
    }

    // Let skin do its setup (can be async). Only then resume reads.
    try {
      await this.tcpSkin.onConnection(socket, this, ctx);
    } catch (err) {
      this.emit('skinError', err, socket, ctx);
      return this._safeDestroy(socket);
    }

    // Resume reads after skin is ready
    try { socket.resume(); } catch {}
    this.emit('connection', socket, ctx);
  }

  _handleData(socket, chunk) {
    const ctx = this._ctx.get(socket);
    if (ctx) {
      ctx.bytesIn += chunk.length;
      ctx.lastActiveAt = Date.now();
    }

    try {
      const r = this.tcpSkin.onData(socket, chunk, ctx);
      // If skin returns a promise, pause until it resolves
      if (r && typeof r.then === 'function') {
        try { socket.pause(); } catch {}
        r.then(() => { try { socket.resume(); } catch {} })
         .catch((err) => {
           this.emit('skinError', err, socket, ctx);
           this._safeDestroy(socket);
         });
      }
    } catch (err) {
      this.emit('skinError', err, socket, ctx);
      this._safeDestroy(socket);
    }
  }
}
