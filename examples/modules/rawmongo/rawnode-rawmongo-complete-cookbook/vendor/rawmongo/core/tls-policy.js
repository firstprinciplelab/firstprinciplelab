'use strict';

import tls from 'node:tls';
import crypto from 'node:crypto';
import { RawMongoConfigurationError } from '../errors.js';

const SENSITIVE = new Set(['key', 'cert', 'ca', 'pfx', 'passphrase', 'crl', 'secureContext']);
const OLD_TLS = new Set(['TLSv1', 'TLSv1.1']);

function normalizeFingerprint(value) {
  if (value == null || value === '') return null;
  const normalized = String(value).replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (normalized.length !== 64) {
    throw new RawMongoConfigurationError('TLS SHA-256 fingerprint pins must contain exactly 64 hexadecimal characters.');
  }
  return normalized;
}

function safeEqualHex(left, right) {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Validated, redacted TLS configuration for MongoDB sockets. It accepts every
 * native node:tls option but adds strict-profile safety and certificate pinning.
 */
export class MongoTlsPolicy {
  constructor(options = {}, context = {}) {
    this.profile = context.profile || options.profile || 'compat';
    this.enabled = options.enabled !== false;
    this.allowInsecure = options.allowInsecure === true || context.allowInsecureTls === true;
    this.options = {
      minVersion: options.minVersion || (this.profile === 'compat' ? undefined : 'TLSv1.2'),
      ...options,
    };
    delete this.options.enabled;
    delete this.options.profile;
    delete this.options.allowInsecure;
    this.fingerprint256 = normalizeFingerprint(
      options.fingerprint256 || options.certFingerprint256 || options.pinSHA256,
    );
    delete this.options.fingerprint256;
    delete this.options.certFingerprint256;
    delete this.options.pinSHA256;
    this._validate();
    Object.freeze(this.options);
  }

  _validate() {
    const rejectUnauthorized = this.options.rejectUnauthorized !== false;
    if ((this.profile === 'strict' || this.profile === 'production') && !rejectUnauthorized && !this.allowInsecure) {
      throw new RawMongoConfigurationError(
        'TLS certificate verification cannot be disabled in production/strict profile without allowInsecureTls: true.',
      );
    }
    if (this.profile === 'strict' && OLD_TLS.has(this.options.minVersion)) {
      throw new RawMongoConfigurationError('Strict RawMongo TLS requires TLSv1.2 or newer.');
    }
    if (this.fingerprint256 && !rejectUnauthorized && !this.allowInsecure) {
      throw new RawMongoConfigurationError('Certificate pinning requires certificate verification.');
    }
  }

  connectOptions(host = null) {
    const configuredIdentityCheck = this.options.checkServerIdentity;
    const fingerprint256 = this.fingerprint256;
    const output = {
      ...this.options,
      rejectUnauthorized: this.options.rejectUnauthorized !== false,
    };
    if (host && !output.servername && !String(host).startsWith('/')) output.servername = String(host);

    if (fingerprint256 || configuredIdentityCheck) {
      output.checkServerIdentity = (servername, certificate) => {
        const standard = configuredIdentityCheck
          ? configuredIdentityCheck(servername, certificate)
          : tls.checkServerIdentity(servername, certificate);
        if (standard) return standard;
        if (!fingerprint256) return undefined;
        const actual = normalizeFingerprint(certificate?.fingerprint256);
        if (!actual || !safeEqualHex(actual, fingerprint256)) {
          return new RawMongoConfigurationError(`TLS certificate fingerprint mismatch for ${servername}.`);
        }
        return undefined;
      };
    }
    return output;
  }

  createSecureContext(overrides = {}) {
    return tls.createSecureContext({ ...this.options, ...overrides });
  }

  snapshot() {
    const options = {};
    for (const [key, value] of Object.entries(this.options)) {
      options[key] = SENSITIVE.has(key) ? '[configured]' : value;
    }
    return Object.freeze({
      enabled: this.enabled,
      profile: this.profile,
      rejectUnauthorized: this.options.rejectUnauthorized !== false,
      fingerprintPinned: !!this.fingerprint256,
      minVersion: this.options.minVersion || null,
      maxVersion: this.options.maxVersion || null,
      servername: this.options.servername || null,
      configured: Object.freeze(options),
    });
  }
}

export function createMongoTlsPolicy(options = {}, context = {}) {
  return options instanceof MongoTlsPolicy ? options : new MongoTlsPolicy(options, context);
}
