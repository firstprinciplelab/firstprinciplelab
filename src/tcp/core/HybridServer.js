'use strict';

import net from 'node:net';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { normalizeTcpOptions } from '../config/TcpConfiguration.js';
import { AdmissionController } from './AdmissionController.js';
import { ConnectionRegistry } from './ConnectionRegistry.js';
import { ProxyProtocolParser } from './ProxyProtocolParser.js';
import { ProtocolClassifier } from './ProtocolClassifier.js';
import { MemoryBudget } from '../flow/MemoryBudget.js';
import { SERVER_STATE } from './ServerState.js';
import { TcpHealth } from '../observability/TcpHealth.js';
import { MetricsRegistry } from '../observability/MetricsRegistry.js';
import { TrustedProxyPolicy } from '../security/TrustedProxyPolicy.js';
import { TcpProtocolError, TcpStateError, TcpTimeoutError } from '../errors/TcpError.js';

function normalizeIp(address) {
  if (!address) return 'unknown';
  const value = String(address);
  return value.startsWith('::ffff:') ? value.slice(7) : value;
}

function delay(ms, unrefTimers = false) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, Math.max(0, ms));
    if (unrefTimers) timer.unref?.();
  });
}

export default class HybridServer extends EventEmitter {
  constructor(tcpSkin, httpApp, udpApp = null, options = {}) {
    super();
    if (!tcpSkin || typeof tcpSkin.onConnection !== 'function' || typeof tcpSkin.onData !== 'function') {
      throw new TypeError('HybridServer requires a TCP skin');
    }

    this.tcpSkin = tcpSkin;
    this.httpApp = httpApp;
    this.udpApp = udpApp;
    const config = normalizeTcpOptions(options.server ? options : {
      profile: options.profile || 'compat',
      server: options,
      flow: options.flow,
      protocol: options.protocol,
      compression: options.compression,
      workers: options.workers,
      observability: options.observability,
      security: options.security,
    });
    this.config = config;
    const proxyProtocol = options.proxyProtocol ?? config.security?.proxyProtocol ?? false;
    const classification = options.classification && typeof options.classification === 'object'
      ? options.classification
      : {};
    const ambiguityDefault = ['enterprise', 'production', 'safe', 'strict'].includes(config.profile)
      ? 'reject'
      : 'tcp';
    const proxyOptions = typeof proxyProtocol === 'object' ? proxyProtocol : {};
    this.options = {
      ...config.server,
      disambiguationTimeoutMs: classification.timeoutMs ?? options.disambiguationTimeoutMs ?? 300,
      maxSniffBytes: Math.max(8, Number(classification.maxBytes ?? options.maxSniffBytes) || 64),
      ambiguousProtocol: classification.ambiguous ?? options.ambiguousProtocol ?? ambiguityDefault,
      rawPrefaces: classification.rawPrefaces ?? options.rawPrefaces,
      proxyProtocol,
      proxyProtocolRequired: proxyOptions.required === true,
      trustedProxy: proxyOptions.trusted ?? proxyOptions.trustedProxies ?? options.trustedProxy ?? options.trustedProxies ?? false,
      tlsServer: options.tlsServer || null,
      http2Server: options.http2Server || null,
      unknownAlpn: options.unknownAlpn || 'reject',
      logger: options.logger || { debug() {}, info() {}, warn() {}, error() {} },
      allowConnection: typeof options.allowConnection === 'function' ? options.allowConnection : config.server.allowConnection,
      scopeFactory: typeof options.scopeFactory === 'function' ? options.scopeFactory : null,
      closeSkinOnClose: options.closeSkinOnClose !== false,
      closeTlsServerOnClose: options.closeTlsServerOnClose === true,
      closeHttpServerOnClose: options.closeHttpServerOnClose === true,
      startPaused: options.startPaused === true,
      protocols: {
        http: options.protocols?.http !== false,
        tcp: options.protocols?.tcp !== false,
        http2: options.protocols?.http2 === true,
        tls: options.protocols?.tls === true || !!options.tlsServer,
      },
    };
    if (!['reject', 'tcp', 'http'].includes(this.options.ambiguousProtocol)) {
      throw new TypeError(`Unsupported ambiguity policy: ${this.options.ambiguousProtocol}`);
    }

    this.httpServer = options.httpServer === false
      ? null
      : (options.httpServer || http.createServer(this.httpApp || undefined));
    this._ownsHttpServer = options.httpServer == null;
    this.tlsServer = this.options.tlsServer;
    this.state = SERVER_STATE.CREATED;
    this._listenPromise = null;
    this._closePromise = null;
    this._transportClosePromise = null;
    this._closing = false;
    this._active = !this.options.startPaused;
    this._connSeq = 0;
    this.registry = new ConnectionRegistry(options.connections);
    this.memoryBudget = new MemoryBudget({ name: 'tcp-hybrid-global-buffer', maxBytes: config.flow.maxGlobalBufferedBytes });
    this.admission = new AdmissionController({ ...this.options, allowConnection: this.options.allowConnection });
    this.proxyParser = new ProxyProtocolParser(proxyOptions);
    this.trustedProxy = new TrustedProxyPolicy(this.options.trustedProxy);
    this.classifier = new ProtocolClassifier({
      maxBytes: this.options.maxSniffBytes,
      maxFrameSize: config.flow.maxFrameSize,
      rawPrefaces: this.options.rawPrefaces,
      detectors: classification.detectors,
    });
    this.classification = {
      total: 0,
      http: 0,
      http2: 0,
      tcp: 0,
      tls: 0,
      rejected: 0,
      ambiguous: 0,
      timeouts: 0,
      proxyAccepted: 0,
      proxyRejected: 0,
      probeBytes: 0,
      maxProbeBytes: 0,
      durationMsTotal: 0,
      durationMsMax: 0,
      last: null,
    };
    this.metrics = config.observability?.enabled
      ? new MetricsRegistry({ prefix: config.observability.metricsPrefix || 'rawnode_tcp_' })
      : null;
    this.healthMonitor = new TcpHealth(this);
    this.tcpSkin.attachServerResources?.({ server: this, memoryBudget: this.memoryBudget, config: this.config });

    this.server = this._createTransportServer();
    this._attachServerListeners(this.server);
    this.state = SERVER_STATE.READY;
  }

  _createTransportServer() {
    return net.createServer(
      { pauseOnConnect: true, allowHalfOpen: this.options.allowHalfOpen },
      (socket) => { void this._accept(socket); },
    );
  }

  _attachServerListeners(server) {
    server.on('error', (error) => {
      if (this.state !== SERVER_STATE.CLOSED) this.state = SERVER_STATE.FAILED;
      this.emit('error', error);
    });
    server.on('close', () => this.emit('close'));
  }

  _buildContext(socket) {
    const now = Date.now();
    const abortController = new AbortController();
    const secure = socket.encrypted === true;
    let tlsPeer = null;
    if (secure) {
      try {
        const certificate = socket.getPeerCertificate?.();
        if (certificate && Object.keys(certificate).length) {
          tlsPeer = {
            subjectCN: certificate.subject?.CN || null,
            issuerCN: certificate.issuer?.CN || null,
            fingerprint256: certificate.fingerprint256 || null,
            validFrom: certificate.valid_from || null,
            validTo: certificate.valid_to || null,
          };
        }
      } catch {}
    }
    return {
      id: `${process.pid}:hybrid:${++this._connSeq}`,
      ip: normalizeIp(socket.remoteAddress),
      secure,
      alpnProtocol: secure ? socket.alpnProtocol || null : null,
      tlsAuthorized: secure ? socket.authorized === true : null,
      tlsAuthorizationError: secure ? socket.authorizationError || null : null,
      tlsPeer,
      remoteAddress: socket.remoteAddress,
      remotePort: socket.remotePort,
      localAddress: socket.localAddress,
      localPort: socket.localPort,
      connectedAt: now,
      lastActiveAt: now,
      bytesIn: 0,
      bytesOut: 0,
      protocol: null,
      proxy: null,
      principal: null,
      tenantId: null,
      admitted: false,
      server: this,
      scope: null,
      metadata: Object.create(null),
      abortController,
      signal: abortController.signal,
    };
  }

  async _accept(socket) {
    if (this._closing || !this._active) {
      const error = new TcpStateError(this._closing ? 'Hybrid server is draining' : 'Hybrid server is not active', {
        code: this._closing ? 'TCP_HYBRID_DRAINING' : 'TCP_HYBRID_NOT_ACTIVE',
      });
      this.metrics?.inc('pre_activation_rejections_total');
      this.emit('connectionRejected', { accepted: false, reason: error.code, error, socket, context: null });
      return socket.destroy(error);
    }
    const context = this._buildContext(socket);
    this.registry.add(socket, context);

    let closed = false;
    socket.once('close', () => {
      if (closed) return;
      closed = true;
      this.registry.remove(socket);
      context.abortController.abort(new Error('CONNECTION_CLOSED'));
      Promise.resolve(context.scope?.close?.()).catch(() => {});
      if (context.protocol === 'tcp') {
        try { this.tcpSkin.onDisconnect?.(socket, this, context); } catch {}
      }
      this.emit('disconnect', socket, context);
    });
    socket.on('error', (error) => this.emit('socketError', error, socket, context));
    socket.on('timeout', () => {
      this.emit('socketTimeout', socket, context);
      try { this.tcpSkin.onTimeout?.(socket, this, context); } catch {}
      try { socket.destroy(); } catch {}
    });
    try {
      socket.setNoDelay(this.options.noDelay !== false);
      socket.setKeepAlive(this.options.keepAlive !== false, this.options.keepAliveInitialDelay);
      socket.setTimeout(Math.max(0, Number(this.options.socketTimeoutMs) || 0));
    } catch {}

    if (this.options.proxyProtocol) {
      const trusted = this.trustedProxy.allows(socket.remoteAddress, socket);
      context.metadata.proxyProtocolTrusted = trusted;
      if (!trusted && this.options.proxyProtocolRequired) {
        const error = new TcpProtocolError('Proxy Protocol sender is not trusted', {
          code: 'PROXY_SENDER_UNTRUSTED',
          meta: { remoteAddress: normalizeIp(socket.remoteAddress) },
        });
        this.classification.proxyRejected++;
        this.metrics?.inc('proxy_rejected_total');
        this.emit('protocolError', error, socket, context);
        socket.destroy(error);
        return;
      }
      this._sniff(socket, context, { parseProxy: trusted });
      return;
    }
    if (!(await this._ensureAdmitted(socket, context))) return;
    this._sniff(socket, context, { parseProxy: false });
  }

  async _ensureAdmitted(socket, context) {
    if (context.admitted) return true;
    const decision = await this.admission.admit(socket, context, {
      closing: this._closing,
      totalConnections: this.connections,
      connectionsForIp: Math.max(0, this.registry.countByIp(context.ip) - 1),
    });
    if (!decision.accepted || socket.destroyed) {
      this.emit('connectionRejected', { ...decision, socket, context });
      try { socket.destroy(decision.error); } catch {}
      return false;
    }
    context.admitted = true;
    if (this.options.scopeFactory && !context.scope) {
      try { context.scope = await this.options.scopeFactory(context); }
      catch (error) {
        this.emit('connectionRejected', { accepted: false, reason: 'SCOPE_CREATION_FAILED', error, socket, context });
        try { socket.destroy(error); } catch {}
        return false;
      }
    }
    this.emit('connection', socket, context);
    return true;
  }

  _preclassify(_socket, _context) { return null; }

  _sniff(socket, context, options = {}) {
    const startedAt = performance.now();
    const parseProxy = options.parseProxy === true;
    const maxProbeBytes = this.options.maxSniffBytes + (parseProxy ? this.proxyParser.maxHeaderBytes : 0);
    const probe = Buffer.allocUnsafe(maxProbeBytes);
    const pending = [];
    let probeLength = 0;
    let pendingBytes = 0;
    let identified = false;
    let timer = null;
    let proxyResolved = !parseProxy;
    let proxyConsumedBytes = 0;
    let proxyCandidate = false;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      socket.off('data', onData);
    };

    const record = (protocol, reason, extra = {}) => {
      const durationMs = performance.now() - startedAt;
      this.classification.total++;
      if (protocol && protocol in this.classification) this.classification[protocol]++;
      if (extra.ambiguous) this.classification.ambiguous++;
      if (extra.timeout) this.classification.timeouts++;
      this.classification.probeBytes += probeLength;
      this.classification.maxProbeBytes = Math.max(this.classification.maxProbeBytes, probeLength);
      this.classification.durationMsTotal += durationMs;
      this.classification.durationMsMax = Math.max(this.classification.durationMsMax, durationMs);
      this.classification.last = {
        at: Date.now(),
        protocol,
        reason,
        probeBytes: probeLength,
        pendingBytes,
        durationMs,
        ambiguous: extra.ambiguous === true,
        timeout: extra.timeout === true,
      };
      this.metrics?.inc('classification_total');
      if (protocol) this.metrics?.countBy('classification_by_protocol', protocol);
      if (extra.ambiguous) this.metrics?.inc('classification_ambiguous_total');
      if (extra.timeout) this.metrics?.inc('classification_timeout_total');
      this.metrics?.observe('classification_duration_ms', durationMs);
      this.emit('classification', { ...this.classification.last, socket, context });
    };

    const fail = (reason, extra = {}) => {
      if (identified) return;
      identified = true;
      cleanup();
      const error = reason instanceof Error
        ? reason
        : new TcpProtocolError(String(reason), { code: String(reason), meta: extra.meta || null });
      this.classification.rejected++;
      record(null, error.code || error.message, extra);
      this.metrics?.inc('classification_rejected_total');
      this.emit('protocolError', error, socket, context);
      try { socket.destroy(error); } catch {}
    };

    const appendProbe = (chunk) => {
      pending.push(chunk);
      pendingBytes += chunk.length;
      if (probeLength >= probe.length) return;
      const length = Math.min(chunk.length, probe.length - probeLength);
      chunk.copy(probe, probeLength, 0, length);
      probeLength += length;
    };

    const applicationChunks = () => {
      let skip = proxyConsumedBytes;
      const output = [];
      for (const chunk of pending) {
        if (skip >= chunk.length) {
          skip -= chunk.length;
          continue;
        }
        output.push(skip > 0 ? chunk.subarray(skip) : chunk);
        skip = 0;
      }
      return output;
    };

    const unshiftAll = (chunks) => {
      for (let index = chunks.length - 1; index >= 0; index--) {
        if (chunks[index]?.length) socket.unshift(chunks[index]);
      }
    };

    const handoff = async (protocol, chunks = applicationChunks(), meta = {}) => {
      if (identified) return;
      identified = true;
      cleanup();
      try { socket.pause(); } catch {}
      const enabled = protocol === 'http' ? this.options.protocols.http
        : protocol === 'http2' ? this.options.protocols.http2
        : protocol === 'tls' ? this.options.protocols.tls
        : protocol === 'tcp' ? this.options.protocols.tcp
        : false;
      if (!enabled) {
        const error = new TcpProtocolError(`Protocol '${protocol}' is disabled on this listener`, {
          code: 'TCP_PROTOCOL_DISABLED', meta: { protocol },
        });
        this.classification.rejected++;
        record(null, error.code, { meta: { protocol } });
        this.metrics?.inc('classification_rejected_total');
        this.emit('protocolError', error, socket, context);
        return socket.destroy(error);
      }
      if (!(await this._ensureAdmitted(socket, context)) || socket.destroyed) return;
      context.protocol = protocol;
      context.metadata.classificationReason = meta.reason || null;
      context.lastActiveAt = Date.now();
      record(protocol, meta.reason || protocol, meta);

      if (protocol === 'http') {
        if (!this.httpServer || typeof this.httpServer.emit !== 'function') {
          const error = new TcpProtocolError('HTTP transport is not configured', { code: 'HTTP_TRANSPORT_UNAVAILABLE' });
          this.emit('protocolError', error, socket, context);
          return socket.destroy(error);
        }
        unshiftAll(chunks);
        this.httpServer.emit('connection', socket);
        if (!socket.destroyed) socket.resume();
        this.emit('protocol', 'http', socket, context);
        return;
      }

      if (protocol === 'http2') {
        if (!this.options.http2Server || typeof this.options.http2Server.emit !== 'function') {
          const error = new TcpProtocolError('HTTP/2 is not enabled for this hybrid listener', { code: 'HTTP2_NOT_CONFIGURED' });
          this.emit('protocolError', error, socket, context);
          return socket.destroy(error);
        }
        unshiftAll(chunks);
        this.options.http2Server.emit('connection', socket);
        if (!socket.destroyed) socket.resume();
        this.emit('protocol', 'http2', socket, context);
        return;
      }

      if (protocol === 'tls') {
        if (!this.tlsServer || typeof this.tlsServer.emit !== 'function') {
          const error = new TcpProtocolError('TLS was detected but no TLS server is configured', { code: 'TLS_TRANSPORT_UNAVAILABLE' });
          this.emit('protocolError', error, socket, context);
          return socket.destroy(error);
        }
        unshiftAll(chunks);
        this.tlsServer.emit('connection', socket);
        if (!socket.destroyed) socket.resume();
        this.emit('protocol', 'tls', socket, context);
        return;
      }

      if (protocol !== 'tcp') {
        const error = new TcpProtocolError(`Unsupported classified protocol: ${protocol}`, { code: 'TCP_CLASSIFICATION_UNSUPPORTED' });
        this.emit('protocolError', error, socket, context);
        return socket.destroy(error);
      }

      try { await this.tcpSkin.onConnection(socket, this, context); }
      catch (error) {
        this.emit('skinError', error, socket, context);
        try { socket.destroy(error); } catch {}
        return;
      }

      const pump = async (chunk) => {
        context.bytesIn += chunk.length;
        context.lastActiveAt = Date.now();
        const result = this.tcpSkin.onData(socket, chunk, context);
        if (result?.then) await result;
      };
      const onTcpData = (chunk) => {
        try {
          const result = pump(chunk);
          if (result?.then) {
            socket.pause();
            result.then(() => { if (!socket.destroyed && !this._closing) socket.resume(); })
              .catch((error) => { this.emit('skinError', error, socket, context); socket.destroy(error); });
          }
        } catch (error) {
          this.emit('skinError', error, socket, context);
          socket.destroy(error);
        }
      };
      socket.on('data', onTcpData);
      try {
        for (const chunk of chunks) if (chunk?.length) await pump(chunk);
      } catch (error) {
        this.emit('skinError', error, socket, context);
        socket.destroy(error);
        return;
      }
      if (!socket.destroyed && !this._closing) socket.resume();
      this.emit('protocol', 'tcp', socket, context);
    };

    const resolveAmbiguous = (reason, extra = {}) => {
      const policy = this.options.ambiguousProtocol;
      if (policy === 'reject') return fail('TCP_PROTOCOL_AMBIGUOUS', { ...extra, ambiguous: true, meta: { reason } });
      return void handoff(policy, applicationChunks(), { ...extra, ambiguous: true, reason: `ambiguous:${reason}` });
    };

    const inspect = () => {
      const view = probe.subarray(0, probeLength);
      if (!proxyResolved) {
        const parsed = this.proxyParser.parse(view);
        proxyCandidate = parsed.status === 'need-more';
        if (parsed.status === 'need-more') {
          if (probeLength >= this.proxyParser.maxHeaderBytes) fail('PROXY_HEADER_TOO_LARGE');
          return;
        }
        if (parsed.status === 'invalid') return fail(parsed.reason);
        if (parsed.status === 'none') {
          if (this.options.proxyProtocolRequired) return fail('PROXY_HEADER_REQUIRED');
          proxyResolved = true;
          proxyConsumedBytes = 0;
        } else {
          proxyResolved = true;
          proxyConsumedBytes = parsed.consumedBytes || 0;
          context.proxy = parsed.proxy;
          this.classification.proxyAccepted++;
          this.metrics?.inc('proxy_accepted_total');
          if (parsed.proxy?.command === 'PROXY' && parsed.proxy.sourceAddress) {
            this.registry.updateIp(socket, normalizeIp(parsed.proxy.sourceAddress));
            context.ip = normalizeIp(parsed.proxy.sourceAddress);
            context.remoteAddress = parsed.proxy.sourceAddress;
            context.remotePort = parsed.proxy.sourcePort;
            context.localAddress = parsed.proxy.destinationAddress || context.localAddress;
            context.localPort = parsed.proxy.destinationPort ?? context.localPort;
          }
          this.emit('proxy', parsed.proxy, socket, context);
        }
      }

      const available = Math.max(0, probeLength - proxyConsumedBytes);
      const sniff = view.subarray(proxyConsumedBytes, proxyConsumedBytes + Math.min(available, this.options.maxSniffBytes));
      const result = this.classifier.classify(sniff);
      if (result.status === 'invalid') return fail(result.reason, { meta: result.frame || null });
      if (result.status === 'identified') return void handoff(result.protocol, applicationChunks(), { reason: result.reason });
      if (result.status === 'ambiguous') return resolveAmbiguous(result.reason);
      if (pendingBytes - proxyConsumedBytes >= this.options.maxSniffBytes) return resolveAmbiguous('sniff-budget-exhausted');
    };

    const onData = (chunk) => {
      if (identified || !chunk?.length) return;
      appendProbe(chunk);
      inspect();
    };

    const preclassified = this._preclassify(socket, context);
    if (preclassified === 'reject') {
      fail('TLS_ALPN_UNSUPPORTED', { meta: { alpnProtocol: context.alpnProtocol } });
      return;
    }
    if (preclassified) {
      void handoff(preclassified, [], { reason: `preclassified:${context.alpnProtocol || preclassified}` });
      return;
    }

    socket.on('data', onData);
    if (this.options.disambiguationTimeoutMs > 0) {
      timer = setTimeout(() => {
        if (!proxyResolved && (this.options.proxyProtocolRequired || proxyCandidate)) {
          fail('PROXY_HEADER_TIMEOUT', { timeout: true });
          return;
        }
        resolveAmbiguous('timeout', { timeout: true });
      }, this.options.disambiguationTimeoutMs);
      if (this.options.unrefTimers) timer.unref?.();
    }
    socket.resume();
  }

  listen(port = this.options.port, host = this.options.host, backlog = this.options.backlog, callback) {
    if (typeof host === 'function') { callback = host; host = this.options.host; backlog = this.options.backlog; }
    else if (typeof backlog === 'function') { callback = backlog; backlog = this.options.backlog; }
    const promise = this.listenAsync(port, host, backlog);
    if (callback) promise.then(() => callback()).catch(() => {});
    return this;
  }

  listenAsync(port = this.options.port, host = this.options.host, backlog = this.options.backlog) {
    if (this.state === SERVER_STATE.LISTENING) return Promise.resolve(this.address());
    if (this._listenPromise) return this._listenPromise;
    if ([SERVER_STATE.DRAINING, SERVER_STATE.CLOSED].includes(this.state)) {
      return Promise.reject(new TcpStateError(`Hybrid server is ${this.state}`, { code: 'TCP_HYBRID_NOT_LISTENABLE' }));
    }
    this._listenPromise = new Promise((resolve, reject) => {
      const cleanup = () => { this.server.off('error', onError); this.server.off('listening', onListening); };
      const onError = (error) => { cleanup(); this._listenPromise = null; this.state = SERVER_STATE.FAILED; reject(error); };
      const onListening = async () => {
        cleanup();
        try {
          const address = this.address();
          const boundPort = typeof address === 'object' && address ? address.port : port;
          if (this.udpApp) {
            if (typeof this.udpApp.listen === 'function') await this.udpApp.listen(boundPort, host);
            else if (typeof this.udpApp.bind === 'function') await this.udpApp.bind(boundPort, host);
          }
          this.state = SERVER_STATE.LISTENING;
          this.emit('listening', address);
          resolve(address);
        } catch (error) {
          try { this.server.close(); } catch {}
          this.state = SERVER_STATE.FAILED;
          reject(error);
        }
      };
      this.server.once('error', onError);
      this.server.once('listening', onListening);
      try {
        this.server.listen({
          port,
          host,
          backlog,
          ipv6Only: this.options.ipv6Only === true,
          reusePort: this.options.reusePort === true,
        });
      } catch (error) { onError(error); }
    });
    return this._listenPromise;
  }

  address() { try { return this.server.address(); } catch { return null; } }
  activate() { this._active = true; this.emit('activated', this.address()); return this; }
  deactivate() { this._active = false; return this; }
  get active() { return this._active && !this._closing; }
  get connections() { return this.registry.size; }
  getConnectionContext(socket) { return this.registry.get(socket); }
  getConnectionById(id) { return this.registry.getById(id); }
  connectionsSnapshot(options) { return this.registry.snapshot(options); }
  _trackBytesOut(socket, bytes) {
    const context = this.registry.get(socket);
    if (context) { context.bytesOut += Number(bytes) || 0; context.lastActiveAt = Date.now(); }
  }

  beginDrain(options = {}) {
    if (this.state === SERVER_STATE.CLOSED) return this;
    if (!this._closing) {
      this._closing = true;
      this.state = SERVER_STATE.DRAINING;
      this.emit('draining', { connections: this.connections, graceful: options.graceful !== false });
      if (options.drainSkin !== false) this.tcpSkin.beginDrain?.({ server: this, timeoutMs: options.timeoutMs });
    }
    if (!this._transportClosePromise) {
      this._transportClosePromise = this.server.listening
        ? new Promise((resolve) => {
            try { this.server.close(() => resolve()); }
            catch { resolve(); }
          })
        : Promise.resolve();
    }
    return this;
  }

  waitForTransportClose() { return this._transportClosePromise || Promise.resolve(); }

  close(options = {}) {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._close(options);
    return this._closePromise;
  }

  async _close({
    graceful = true,
    timeoutMs = this.options.drainTimeoutMs || 10_000,
    forceCloseTimeoutMs = this.options.forceCloseTimeoutMs || 2_000,
    drainSkin = true,
  } = {}) {
    if (this.state === SERVER_STATE.CLOSED) return;
    this.beginDrain({ graceful, timeoutMs, drainSkin });
    const closeServer = this.waitForTransportClose();

    if (graceful && drainSkin) {
      let timer = null;
      try {
        await Promise.race([
          Promise.resolve(this.tcpSkin.waitForIdle?.()),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new TcpTimeoutError('Hybrid server drain timed out', { code: 'TCP_HYBRID_DRAIN_TIMEOUT' })), timeoutMs);
            if (this.options.unrefTimers) timer.unref?.();
          }),
        ]);
      } catch (error) { this.emit('drainTimeout', error); }
      finally { if (timer) clearTimeout(timer); }
    }

    for (const socket of this.registry.sockets) {
      try { graceful ? socket.end() : socket.destroy(); } catch {}
    }
    if (graceful && this.connections) {
      const deadline = Date.now() + forceCloseTimeoutMs;
      while (this.connections && Date.now() < deadline) await delay(25, this.options.unrefTimers);
    }
    for (const socket of this.registry.sockets) { try { socket.destroy(); } catch {} }

    await closeServer;
    try { await this.udpApp?.close?.(); } catch (error) { this.emit('udpError', error); }
    if (this.options.closeTlsServerOnClose) {
      try { await new Promise((resolve) => this.tlsServer?.close?.(() => resolve()) || resolve()); } catch {}
    }
    if (this.options.closeHttpServerOnClose && this._ownsHttpServer) {
      try { await new Promise((resolve) => this.httpServer?.close?.(() => resolve()) || resolve()); } catch {}
    }
    if (this.options.closeSkinOnClose && drainSkin) {
      try { await this.tcpSkin.close?.({ server: this, graceful }); } catch (error) { this.emit('skinError', error); }
    }
    this.admission.close();
    this.memoryBudget.release(this.memoryBudget.usedBytes);
    this.state = SERVER_STATE.CLOSED;
  }

  pressure() {
    const skin = this.tcpSkin.pressure?.() || null;
    return {
      connections: this.connections,
      memoryBudget: this.memoryBudget.snapshot(),
      admission: this.admission.snapshot(),
      skin,
      saturated: (this.memoryBudget.maxBytes > 0 && this.memoryBudget.usedBytes >= this.memoryBudget.maxBytes) || skin?.saturated === true,
    };
  }

  health() { return this.healthMonitor.snapshot(); }
  classificationSnapshot() {
    const total = this.classification.total || 0;
    return {
      ...this.classification,
      averageDurationMs: total ? this.classification.durationMsTotal / total : 0,
      policy: this.options.ambiguousProtocol,
      timeoutMs: this.options.disambiguationTimeoutMs,
      maxBytes: this.options.maxSniffBytes,
      trustedProxy: this.trustedProxy.snapshot(),
    };
  }
  snapshot() {
    return {
      state: this.state,
      active: this.active,
      protocols: { ...this.options.protocols },
      address: this.address(),
      connections: this.connections,
      pressure: this.pressure(),
      classification: this.classificationSnapshot(),
      metrics: this.metrics?.snapshot?.() || null,
      configProfile: this.config.profile,
    };
  }
  ref() { this.server.ref?.(); this.udpApp?.ref?.(); this.tcpSkin.ref?.(); return this; }
  unref() { this.server.unref?.(); this.udpApp?.unref?.(); this.tcpSkin.unref?.(); return this; }
  async [Symbol.asyncDispose]() { await this.close(); }
}
