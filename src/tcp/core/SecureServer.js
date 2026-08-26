'use strict';

import tls from 'node:tls';
import { X509Certificate } from 'node:crypto';
import { BaseRawNodeServer } from './BaseServer.js';
import { TlsSessionCache } from './TlsSessionCache.js';
import { TlsContextManager } from './TlsContextManager.js';
import { TlsPolicy } from '../security/TlsPolicy.js';

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function hasTlsMaterial(value) { return !!(value?.key || value?.cert || value?.pfx || value?.ca || value?.secureContext); }

export default class SecureRawNodeServer extends BaseRawNodeServer {
  constructor(skin, tlsOptions = {}, options = {}) {
    const legacySignature = !hasTlsMaterial(tlsOptions) && (!options || Object.keys(options).length === 0);
    const serverOptions = legacySignature ? tlsOptions : options;
    super(skin, serverOptions, { deferServerInitialization: true });
    this.tlsOptions = legacySignature ? {} : { ...(tlsOptions || {}) };
    this.secureOptions = serverOptions || {};
    const sessionResumption = this.secureOptions.sessionResumption;
    this._sessionResumption = isObject(sessionResumption) ? sessionResumption : (sessionResumption === false ? { enabled: false } : { enabled: true });
    this._sessionCache = null;
    if (this._sessionResumption.enabled !== false && this._sessionResumption.cache !== false) this._sessionCache = new TlsSessionCache({ ...(isObject(this._sessionResumption.cache) ? this._sessionResumption.cache : {}), unrefTimers: this.options.unrefTimers });
    const mtls = this.secureOptions.mtls;
    this._mtls = isObject(mtls) ? mtls : (mtls === true ? { required: true } : null);
    this._alpn = this.secureOptions.alpnProtocols || this.tlsOptions.ALPNProtocols || null;
    this._tlsPolicy = new TlsPolicy(this.secureOptions.tlsPolicy || {});
    this._sni = new TlsContextManager({ contexts: this.secureOptions.sni?.contexts || this.secureOptions.sni || {} });
    this._certificateInfo = null;
    if (this.secureOptions.validateTls === true || this.config.profile === 'enterprise') this._certificateInfo = this._tlsPolicy.validate(this.tlsOptions);
    else this._certificateInfo = this._inspectCertificate(this.tlsOptions.cert);
    this._initializeServer();
  }

  _createServer() {
    const tlsOptions = {
      minVersion: this.secureOptions.minVersion || this.tlsOptions.minVersion || (this.config.profile === 'enterprise' ? 'TLSv1.2' : undefined),
      ...this.tlsOptions,
      allowHalfOpen: this.options.allowHalfOpen,
      pauseOnConnect: this.options.pauseOnConnect,
      handshakeTimeout: Number(this.secureOptions.handshakeTimeoutMs) || 120_000,
    };
    if (this._alpn && !tlsOptions.ALPNProtocols) tlsOptions.ALPNProtocols = this._alpn;
    if (this._mtls) {
      tlsOptions.requestCert = this._mtls.requestCert !== false;
      tlsOptions.rejectUnauthorized = !!this._mtls.required;
      if (this._mtls.ca && !tlsOptions.ca) tlsOptions.ca = this._mtls.ca;
    }
    if (this._sni.contexts.size && !tlsOptions.SNICallback) tlsOptions.SNICallback = (servername, callback) => this._sni.callback(servername, callback);
    const server = tls.createServer(tlsOptions, (socket) => this._handleConnection(socket));
    if (this._sessionCache) {
      server.on('newSession', (sessionId, sessionData, callback) => { try { this._sessionCache.set(sessionId, sessionData); } finally { callback?.(); } });
      server.on('resumeSession', (sessionId, callback) => { let data = null; try { data = this._sessionCache.get(sessionId); } catch {} callback(null, data); });
    }
    server.on('tlsClientError', (error, socket) => { this.emit('tlsClientError', error, socket); this.log.warn?.('[tcp:tls] client error', { message: error?.message, remoteAddress: socket?.remoteAddress }); });
    server.on('secureConnection', (socket) => this.emit('secureConnection', socket, this.getConnectionContext(socket)));
    if (typeof this.secureOptions.keylog === 'function') server.on('keylog', this.secureOptions.keylog);
    return server;
  }

  addSniContext(servername, contextOptions) { this._sni.set(servername, contextOptions); this.server?.addContext?.(servername, contextOptions); return this; }
  removeSniContext(servername) { this._sni.remove(servername); return this; }
  updateSecureContext(options = {}) { this.tlsOptions = { ...this.tlsOptions, ...options }; this.server?.setSecureContext?.(this.tlsOptions); this._certificateInfo = this._inspectCertificate(this.tlsOptions.cert); this.emit('tlsContextUpdated', this._certificateInfo); return this; }
  setTicketKeys(keys) { this.server?.setTicketKeys?.(keys); return this; }
  getCertificateInfo() { return this._certificateInfo; }
  _inspectCertificate(cert) { try { if (!cert) return null; const x509 = new X509Certificate(cert); return { subject: x509.subject, issuer: x509.issuer, validFrom: x509.validFrom, validTo: x509.validTo, fingerprint256: x509.fingerprint256, daysRemaining: Math.floor((Date.parse(x509.validTo) - Date.now()) / 86_400_000) }; } catch { return null; } }
  pressure() { return { ...super.pressure(), tls: { sessionCache: this._sessionCache?.snapshot?.() || null, sni: this._sni.snapshot(), certificate: this._certificateInfo } }; }
  async _close(options) { try { await super._close(options); } finally { this._sessionCache?.close?.(); } }
  ref() { super.ref(); this._sessionCache?.ref?.(); return this; }
  unref() { super.unref(); this._sessionCache?.unref?.(); return this; }
}
