'use strict';
import { X509Certificate } from 'node:crypto';
import { TcpConfigurationError } from '../errors/TcpError.js';

export class TlsPolicy {
  constructor(options = {}) {
    this.minVersion = options.minVersion || 'TLSv1.2';
    this.rejectUnauthorized = options.rejectUnauthorized !== false;
    this.minimumDaysRemaining = Math.max(0, Number(options.minimumDaysRemaining) || 0);
  }
  apply(tlsOptions = {}) { return { minVersion: tlsOptions.minVersion || this.minVersion, rejectUnauthorized: tlsOptions.rejectUnauthorized ?? this.rejectUnauthorized, ...tlsOptions }; }
  inspectCertificate(cert) {
    if (!cert) return null;
    const x509 = cert instanceof X509Certificate ? cert : new X509Certificate(cert);
    const validTo = Date.parse(x509.validTo); const daysRemaining = Number.isFinite(validTo) ? Math.floor((validTo - Date.now()) / 86_400_000) : null;
    return { subject: x509.subject, issuer: x509.issuer, validFrom: x509.validFrom, validTo: x509.validTo, fingerprint256: x509.fingerprint256, daysRemaining };
  }
  validate(tlsOptions = {}) {
    if (!tlsOptions.key && !tlsOptions.pfx) throw new TcpConfigurationError('TLS server requires key or pfx', { code: 'TCP_TLS_KEY_REQUIRED' });
    if (!tlsOptions.cert && !tlsOptions.pfx) throw new TcpConfigurationError('TLS server requires cert or pfx', { code: 'TCP_TLS_CERT_REQUIRED' });
    const info = tlsOptions.cert ? this.inspectCertificate(tlsOptions.cert) : null;
    if (info?.daysRemaining != null && info.daysRemaining < this.minimumDaysRemaining) throw new TcpConfigurationError(`TLS certificate expires too soon (${info.daysRemaining} days)`, { code: 'TCP_TLS_CERT_EXPIRING', meta: info });
    return info;
  }
}
export default TlsPolicy;
