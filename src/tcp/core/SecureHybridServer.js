'use strict';

import tls from 'node:tls';
import { X509Certificate } from 'node:crypto';
import HybridServer from './HybridServer.js';
import { TlsPolicy } from '../security/TlsPolicy.js';
import { TlsSessionCache } from './TlsSessionCache.js';
import { TlsContextManager } from './TlsContextManager.js';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * TLS-only hybrid listener. Once TLS is established, decrypted bytes are
 * classified and routed to HTTP or RawNode TCP on the same secure port.
 */
export default class SecureHybridServer extends HybridServer {
  constructor(tcpSkin, httpApp, udpApp = null, tlsOptions = {}, options = {}) {
    super(tcpSkin, httpApp, udpApp, options);

    const oldServer = this.server;
    try { oldServer.removeAllListeners(); } catch {}

    this.tlsOptions = { ...(tlsOptions || {}) };
    this.tlsPolicy = new TlsPolicy(options.tlsPolicy || options.tls || {});
    this._certificateInfo = this.tlsPolicy.validate(this.tlsOptions, {
      production: options.profile === 'enterprise' || options.profile === 'production',
    });

    const mtls = options.mtls;
    this._mtls = isObject(mtls) ? mtls : (mtls === true ? { required: true } : null);
    this._alpn = options.alpnProtocols || this.tlsOptions.ALPNProtocols || null;
    this._sni = new TlsContextManager({ contexts: options.sni?.contexts || options.sni || {} });

    const sessionResumption = options.sessionResumption;
    this._sessionResumption = isObject(sessionResumption)
      ? sessionResumption
      : (sessionResumption === false ? { enabled: false } : { enabled: true });
    this._sessionCache = null;
    if (this._sessionResumption.enabled !== false && this._sessionResumption.cache !== false) {
      this._sessionCache = new TlsSessionCache({
        ...(isObject(this._sessionResumption.cache) ? this._sessionResumption.cache : {}),
        unrefTimers: this.options.unrefTimers,
      });
    }

    const secureOptions = {
      minVersion: options.minVersion || this.tlsOptions.minVersion || (this.config.profile === 'enterprise' ? 'TLSv1.2' : undefined),
      ...this.tlsOptions,
      allowHalfOpen: this.options.allowHalfOpen,
      pauseOnConnect: true,
      handshakeTimeout: Math.max(1, Number(options.handshakeTimeoutMs) || 120_000),
    };
    if (this._alpn && !secureOptions.ALPNProtocols) secureOptions.ALPNProtocols = this._alpn;
    if (this._mtls) {
      secureOptions.requestCert = this._mtls.requestCert !== false;
      secureOptions.rejectUnauthorized = this._mtls.required === true;
      if (this._mtls.ca && !secureOptions.ca) secureOptions.ca = this._mtls.ca;
    }
    if (this._sni.contexts.size && !secureOptions.SNICallback) {
      secureOptions.SNICallback = (servername, callback) => this._sni.callback(servername, callback);
    }

    this.server = tls.createServer(secureOptions, (socket) => { void this._accept(socket); });
    this._attachServerListeners(this.server);
    if (this._sessionCache) {
      this.server.on('newSession', (sessionId, sessionData, callback) => {
        try { this._sessionCache.set(sessionId, sessionData); }
        finally { callback?.(); }
      });
      this.server.on('resumeSession', (sessionId, callback) => {
        let data = null;
        try { data = this._sessionCache.get(sessionId); } catch {}
        callback(null, data);
      });
    }
    this.server.on('tlsClientError', (error, socket) => this.emit('tlsClientError', error, socket));
    this.server.on('secureConnection', (socket) => this.emit('secureConnection', socket, this.getConnectionContext(socket)));
    if (typeof options.keylog === 'function') this.server.on('keylog', options.keylog);
  }

  _inspectCertificate(cert) {
    try {
      if (!cert) return null;
      const x509 = new X509Certificate(cert);
      return {
        subject: x509.subject,
        issuer: x509.issuer,
        validFrom: x509.validFrom,
        validTo: x509.validTo,
        fingerprint256: x509.fingerprint256,
        daysRemaining: Math.floor((Date.parse(x509.validTo) - Date.now()) / 86_400_000),
      };
    } catch { return null; }
  }

  setSecureContext(options = {}) {
    const next = { ...this.tlsOptions, ...options };
    this.tlsPolicy.validate(next, { production: this.config.profile === 'enterprise' });
    this.tlsOptions = next;
    this.server.setSecureContext(next);
    this._certificateInfo = this._inspectCertificate(next.cert);
    this.emit('tlsContextRotated', { at: Date.now(), certificate: this._certificateInfo });
    return this;
  }

  updateSecureContext(options = {}) { return this.setSecureContext(options); }
  addSniContext(servername, contextOptions) { this._sni.set(servername, contextOptions); this.server.addContext?.(servername, contextOptions); return this; }
  removeSniContext(servername) { this._sni.remove(servername); return this; }
  setTicketKeys(keys) { this.server.setTicketKeys?.(keys); return this; }
  getCertificateInfo() { return this._certificateInfo; }

  _preclassify(socket, context) {
    const alpn = socket?.alpnProtocol || context?.alpnProtocol || null;
    if (!alpn) return null;
    if (alpn === 'http/1.1') return 'http';
    if (alpn === 'rawnode-tcp/1' || alpn === 'rawnode-tcp') return 'tcp';
    if (alpn === 'h2') return 'http2';
    if (this.options.unknownAlpn === 'tcp') return 'tcp';
    if (this.options.unknownAlpn === 'http') return 'http';
    return 'reject';
  }

  pressure() {
    return {
      ...super.pressure(),
      tls: {
        sessionCache: this._sessionCache?.snapshot?.() || null,
        sni: this._sni.snapshot(),
        certificate: this._certificateInfo,
      },
    };
  }

  async _close(options) {
    try { await super._close(options); }
    finally { this._sessionCache?.close?.(); }
  }

  ref() { super.ref(); this._sessionCache?.ref?.(); return this; }
  unref() { super.unref(); this._sessionCache?.unref?.(); return this; }
}
