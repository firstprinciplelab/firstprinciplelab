'use strict';

import http from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';

export class HttpServerManager {
  constructor(app, options = {}) {
    this.app = app;
    this.options = options || {};
    this.server = null;
    this.sockets = new Set();
    this.draining = false;
    this.listening = false;
    this.startedAt = null;
  }

  async create(options = {}) {
    if (this.server) return this.server;

    const cfg = { ...this.options, ...(options || {}) };
    const kernel = cfg.kernel || this._resolve('kernel') || this._resolve('http.kernel');
    if (!kernel || typeof kernel.handle !== 'function') {
      throw new Error('[HttpServerManager] Missing HTTP kernel. Bind `kernel` or `http.kernel` before creating the server.');
    }

    const listener = (req, res) => {
      if (this.draining) {
        res.statusCode = 503;
        res.setHeader('Connection', 'close');
        res.setHeader('Retry-After', String(cfg.retryAfterSeconds ?? 5));
        res.end('Service Unavailable');
        return;
      }
      return kernel.handle(req, res);
    };

    this.server = cfg.tls?.enabled ? https.createServer(await this._loadTls(cfg.tls), listener) : http.createServer(listener);
    this._applyServerOptions(this.server, cfg);
    this._trackSockets(this.server);

    const attachWs = cfg.attachWebSocket !== false;
    if (attachWs) {
      const attach = this._resolve('ws.attach') || this._resolve('websocket.attach');
      if (typeof attach === 'function') attach(this.server);
    }

    this.startedAt = Date.now();
    return this.server;
  }

  async listen(port = undefined, host = undefined, options = {}) {
    const cfg = { ...this.options, ...(options || {}) };
    const server = await this.create(cfg);
    const resolvedPort = port ?? cfg.port ?? process.env.PORT ?? 3000;
    const resolvedHost = host ?? cfg.host ?? process.env.HOST ?? '0.0.0.0';

    if (this.listening) return server;

    await new Promise((resolve, reject) => {
      const onError = (err) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        this.listening = true;
        this._dispatch('http:server:listening', { port: resolvedPort, host: resolvedHost });
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(resolvedPort, resolvedHost);
    });

    return server;
  }

  async drain(options = {}) {
    const server = this.server;
    if (!server) return;

    this.draining = true;
    this._dispatch('http:server:draining', { activeSockets: this.sockets.size });

    const timeoutMs = options.timeoutMs ?? this.options.drainTimeoutMs ?? 30_000;
    server.closeIdleConnections?.();

    await Promise.race([
      new Promise((resolve) => server.close(() => resolve())),
      delay(timeoutMs).then(() => {
        for (const socket of this.sockets) {
          try { socket.destroy(); } catch {}
        }
      }),
    ]);

    this.listening = false;
    this._dispatch('http:server:drained', { activeSockets: this.sockets.size });
  }

  async close(options = {}) {
    await this.drain(options);
    this.server = null;
    this.draining = false;
  }

  address() {
    return this.server?.address?.() || null;
  }

  metrics() {
    return {
      listening: this.listening,
      draining: this.draining,
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      sockets: this.sockets.size,
      address: this.address(),
    };
  }

  _applyServerOptions(server, options = {}) {
    const n = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    server.headersTimeout = n(options.headersTimeout ?? process.env.HTTP_HEADERS_TIMEOUT, server.headersTimeout);
    server.requestTimeout = n(options.requestTimeout ?? process.env.HTTP_REQUEST_TIMEOUT, server.requestTimeout);
    server.keepAliveTimeout = n(options.keepAliveTimeout ?? process.env.HTTP_KEEP_ALIVE_TIMEOUT, server.keepAliveTimeout);
    server.maxHeadersCount = n(options.maxHeadersCount ?? process.env.HTTP_MAX_HEADERS_COUNT, server.maxHeadersCount);
    if (options.timeout != null) server.setTimeout(n(options.timeout, 0));
  }

  _trackSockets(server) {
    server.on('connection', (socket) => {
      this.sockets.add(socket);
      socket.on('close', () => this.sockets.delete(socket));
    });
  }

  async _loadTls(tls = {}) {
    const out = { ...tls };
    delete out.enabled;

    if (typeof tls.keyPath === 'string' && !out.key) out.key = await readFile(tls.keyPath);
    if (typeof tls.certPath === 'string' && !out.cert) out.cert = await readFile(tls.certPath);
    if (typeof tls.caPath === 'string' && !out.ca) out.ca = await readFile(tls.caPath);

    delete out.keyPath;
    delete out.certPath;
    delete out.caPath;
    return out;
  }

  _resolve(key) {
    try { return this.app?.resolve?.(key); } catch { return null; }
  }

  _dispatch(event, payload) {
    try { this._resolve('events')?.dispatch?.(event, payload); } catch {}
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}


