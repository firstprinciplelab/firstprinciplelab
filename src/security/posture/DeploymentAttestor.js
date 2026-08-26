'use strict';

import { hmacSha256, randomId, safeEqual, stableStringify } from '../support/safe.js';
import { SecurityConfigurationError } from '../support/errors.js';

export class DeploymentAttestor {
  constructor(options = {}) {
    this.key = options.key || null;
    this.keyId = options.keyId || 'security-attestation-v1';
    this.issuer = options.issuer || process.env.APP_NAME || 'RawNode';
    this.environment = options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.ttlMs = boundedDuration(options.ttlMs, 15 * 60_000);
    this.maxTtlMs = Math.max(this.ttlMs, boundedDuration(options.maxTtlMs, 24 * 60 * 60_000));
    this.clockSkewMs = Math.max(0, Number(options.clockSkewMs) || 30_000);
  }

  sign(payload = {}, options = {}) {
    if (!this.key) {
      throw new SecurityConfigurationError('Deployment attestation key is not configured.', {
        code: 'SECURITY_ATTESTATION_KEY_REQUIRED',
      });
    }
    const now = Number(options.now) || Date.now();
    const ttlMs = Math.min(this.maxTtlMs, boundedDuration(options.ttlMs, this.ttlMs));
    const body = {
      schemaVersion: 1,
      id: options.id || randomId('attestation'),
      keyId: options.keyId || this.keyId,
      issuer: options.issuer || this.issuer,
      environment: options.environment || this.environment,
      issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
      payload,
    };
    const signature = hmacSha256(this.key, stableStringify(body), 'base64url');
    return Object.freeze({ ...body, signature });
  }

  verify(attestation, options = {}) {
    if (!this.key || !attestation?.signature) return failure('SECURITY_ATTESTATION_SIGNATURE_MISSING');
    if (attestation.schemaVersion !== 1 || !attestation.id || !attestation.issuer || !attestation.environment) {
      return failure('SECURITY_ATTESTATION_FORMAT_INVALID');
    }

    const { signature, ...body } = attestation;
    const expected = hmacSha256(this.key, stableStringify(body), 'base64url');
    if (!safeEqual(signature, expected)) return failure('SECURITY_ATTESTATION_SIGNATURE_INVALID');

    const now = Number(options.now) || Date.now();
    const issuedAt = Date.parse(attestation.issuedAt);
    const expiresAt = Date.parse(attestation.expiresAt);
    if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || expiresAt <= issuedAt) {
      return failure('SECURITY_ATTESTATION_TIME_INVALID');
    }
    if (issuedAt > now + (options.clockSkewMs ?? this.clockSkewMs)) return failure('SECURITY_ATTESTATION_ISSUED_IN_FUTURE');
    if (expiresAt <= now) return failure('SECURITY_ATTESTATION_EXPIRED');
    if (expiresAt - issuedAt > (options.maxTtlMs || this.maxTtlMs)) return failure('SECURITY_ATTESTATION_TTL_EXCEEDED');
    if ((options.issuer || this.issuer) && attestation.issuer !== (options.issuer || this.issuer)) return failure('SECURITY_ATTESTATION_ISSUER_MISMATCH');
    if ((options.environment || this.environment) && attestation.environment !== (options.environment || this.environment)) return failure('SECURITY_ATTESTATION_ENVIRONMENT_MISMATCH');
    if (options.keyId && attestation.keyId !== options.keyId) return failure('SECURITY_ATTESTATION_KEY_ID_MISMATCH');
    return { ok: true, attestation };
  }
}

function boundedDuration(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 1_000 ? Math.trunc(number) : fallback;
}
function failure(code) { return { ok: false, code }; }

export default DeploymentAttestor;
