'use strict';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { Facade } from './Facade.js';
import { LegacyAdapterError } from './errors/SupportError.js';
import { byteLength, onceWarning, safeResolve } from './safe.js';

const FALLBACK_SECRET = 'raw_secret_key_change_me';
const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  fallbackSecret: true,
  rejectFallbackSecret: false,
  validateHeader: false,
  validateClaims: false,
  malformedReturnsNull: true,
  diagnostics: true,
  maxTokenBytes: 128 * 1024,
  maxHeaderBytes: 16 * 1024,
  maxPayloadBytes: 96 * 1024,
  maxSignatureBytes: 16 * 1024,
});

let globalSettings = { ...DEFAULT_SETTINGS };
let globalRuntimeOverride = null;
let globalSupportRuntime = null;
const applicationSettings = new WeakMap();
const applicationRuntimes = new WeakMap();
const applicationSupportRuntimes = new WeakMap();
const applicationSecrets = new WeakMap();

function activeApplication(options = {}) {
  return options.app || options.application || Facade.getApplication?.() || null;
}

/**
 * Synchronous HS256 compatibility bridge plus asynchronous access to the
 * canonical RawNode JWT runtime.
 */
export class Jwt {
  static secret = process.env.JWT_SECRET || process.env.APP_KEY || process.env.RAWNODE_APP_KEY || FALLBACK_SECRET;

  static configure(options = {}, context = {}) {
    const input = { ...(options || {}) };
    const app = context.app || context.application || input.app || input.application || null;
    delete input.app;
    delete input.application;
    if (app) applicationSettings.set(app, { ...this._settings({ app }), ...input });
    else globalSettings = { ...globalSettings, ...input };
    return this;
  }

  static setRuntime(runtime, options = {}) {
    const app = options.app || options.application || runtime?.app || null;
    if (app) {
      if (runtime) applicationRuntimes.set(app, runtime);
      else applicationRuntimes.delete(app);
    } else globalRuntimeOverride = runtime || null;
    return runtime;
  }

  static setSupportRuntime(runtime, options = {}) {
    const app = options.app || options.application || runtime?.app || null;
    if (app) {
      if (runtime) applicationSupportRuntimes.set(app, runtime);
      else applicationSupportRuntimes.delete(app);
    } else globalSupportRuntime = runtime || null;
    return runtime;
  }

  static clearApplication(app) {
    if (!app) return false;
    const settings = applicationSettings.delete(app);
    const runtime = applicationRuntimes.delete(app);
    const supportRuntime = applicationSupportRuntimes.delete(app);
    const secret = applicationSecrets.delete(app);
    return settings || runtime || supportRuntime || secret;
  }

  static setApplication(app) { Facade.setApplication(app); return app; }

  static setSecret(secret, options = {}) {
    const app = options.app || options.application || null;
    if (app) {
      if (secret == null) applicationSecrets.delete(app);
      else applicationSecrets.set(app, secret);
    } else this.secret = secret;
    return this;
  }

  static runtime(options = {}) {
    if (options.runtime) return options.runtime;
    const app = activeApplication(options);
    if (app && applicationRuntimes.has(app)) return applicationRuntimes.get(app);
    if (globalRuntimeOverride) return globalRuntimeOverride;
    return safeResolve(app, 'jwt.runtime', null) || safeResolve(app, 'jwt', null);
  }

  static sign(payload, options = {}) {
    const settings = this._settings(options);
    this._assertEnabled(options, settings);
    const secret = this._secret(options, settings);
    const headerObject = { alg: 'HS256', typ: 'JWT', ...(options.header || {}) };
    if (headerObject.alg !== 'HS256') {
      throw new LegacyAdapterError('Synchronous Support Jwt.sign() supports HS256 only. Use signAsync() for other algorithms.', { code: 'SUPPORT_LEGACY_JWT_ALGORITHM_UNSUPPORTED' });
    }
    const header = this.base64UrlEncode(headerObject);
    const body = this.base64UrlEncode(payload);
    this._assertSegmentSize(header, settings.maxHeaderBytes, 'header');
    this._assertSegmentSize(body, settings.maxPayloadBytes, 'payload');
    const signature = this.signStr(`${header}.${body}`, { ...options, secret });
    const token = `${header}.${body}.${signature}`;
    this._assertTokenSize(token, settings);
    this._record('sign', {}, options, settings);
    return token;
  }

  static verify(token, options = {}) {
    const settings = this._settings(options);
    this._assertEnabled(options, settings);
    try {
      const parsed = this.decode(token, { ...options, verify: true });
      this._record('verify', { ok: true }, options, settings);
      return parsed.payload;
    } catch (error) {
      this._record('verify', { ok: false, code: error?.code || error?.name }, options, settings);
      if (options.throw === true || settings.malformedReturnsNull === false) throw error;
      return null;
    }
  }

  static decode(token, options = {}) {
    const settings = this._settings(options);
    this._assertTokenSize(token, settings);
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || parts.some((part) => !part)) {
      throw new LegacyAdapterError('JWT must contain exactly three non-empty segments.', { code: 'SUPPORT_LEGACY_JWT_MALFORMED' });
    }
    const [headerPart, bodyPart, signature] = parts;
    this._assertSegmentSize(headerPart, settings.maxHeaderBytes, 'header');
    this._assertSegmentSize(bodyPart, settings.maxPayloadBytes, 'payload');
    this._assertSegmentSize(signature, settings.maxSignatureBytes, 'signature');
    const header = parseJsonSegment(headerPart, 'header');
    const payload = parseJsonSegment(bodyPart, 'payload');
    if ((options.validateHeader ?? settings.validateHeader) === true) {
      if (header?.alg !== 'HS256') throw new LegacyAdapterError('JWT algorithm is not HS256.', { code: 'SUPPORT_LEGACY_JWT_ALGORITHM_INVALID' });
      if (header?.typ != null && header.typ !== 'JWT') throw new LegacyAdapterError('JWT type is invalid.', { code: 'SUPPORT_LEGACY_JWT_TYPE_INVALID' });
    }
    if (options.verify !== false) {
      const secret = this._secret(options, settings);
      const expected = this.signStr(`${headerPart}.${bodyPart}`, { ...options, secret });
      const actualBuffer = Buffer.from(signature, 'utf8');
      const expectedBuffer = Buffer.from(expected, 'utf8');
      try {
        const valid = actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
        if (!valid) throw new LegacyAdapterError('JWT signature is invalid.', { code: 'SUPPORT_LEGACY_JWT_SIGNATURE_INVALID' });
      } finally {
        actualBuffer.fill(0);
        expectedBuffer.fill(0);
      }
    }
    if ((options.validateClaims ?? settings.validateClaims) === true) validateClaims(payload, options);
    return Object.freeze({ header, payload, signature, token: options.includeToken === true ? String(token) : undefined });
  }

  static signStr(input, options = {}) {
    const settings = this._settings(options);
    const secret = options.secret ?? this._secret(options, settings);
    return createHmac('sha256', secret).update(String(input)).digest('base64url');
  }

  static base64UrlEncode(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }

  static async signAsync(payload, options = {}) {
    const runtime = this.runtime(options);
    if (!runtime || typeof runtime.sign !== 'function') {
      throw new LegacyAdapterError('RawNode JWT runtime is unavailable.', { code: 'SUPPORT_JWT_RUNTIME_UNAVAILABLE' });
    }
    this._record('sign_async', {}, options);
    if (options.key !== undefined || options.secret !== undefined) {
      const key = options.key ?? options.secret;
      const config = cleanRuntimeOptions(options);
      delete config.key;
      delete config.secret;
      return await runtime.sign(payload, key, config);
    }
    return await runtime.sign(payload, cleanRuntimeOptions(options));
  }

  static async verifyAsync(token, options = {}) {
    const runtime = this.runtime(options);
    if (!runtime || typeof runtime.verify !== 'function') {
      throw new LegacyAdapterError('RawNode JWT runtime is unavailable.', { code: 'SUPPORT_JWT_RUNTIME_UNAVAILABLE' });
    }
    try {
      this._record('verify_async', {}, options);
      if (options.key !== undefined || options.secret !== undefined) {
        const key = options.key ?? options.secret;
        const config = cleanRuntimeOptions(options);
        delete config.key;
        delete config.secret;
        return await runtime.verify(token, key, config);
      }
      return await runtime.verify(token, cleanRuntimeOptions(options));
    } catch (error) {
      if (options.safe === true || options.throw === false) return null;
      throw error;
    }
  }

  static async verifySafe(token, options = {}) {
    try { return Object.freeze({ ok: true, value: await this.verifyAsync(token, options), error: null }); }
    catch (error) { return Object.freeze({ ok: false, value: null, error }); }
  }

  static issue(payload, options = {}) { return this.signAsync(payload, options); }

  static status(options = {}) {
    const settings = this._settings(options);
    const app = activeApplication(options);
    const applicationSecret = app && applicationSecrets.has(app);
    const supplied = options.secret !== undefined || options.key !== undefined;
    const secret = supplied
      ? options.secret ?? options.key
      : applicationSecret
        ? applicationSecrets.get(app)
        : this.secret;
    return Object.freeze({
      enabled: settings.enabled !== false,
      configured: secret != null && secret !== '',
      fallback: secret === FALLBACK_SECRET,
      source: supplied ? 'operation' : applicationSecret ? 'application' : 'static',
      validateHeader: settings.validateHeader === true,
      validateClaims: settings.validateClaims === true,
      maxTokenBytes: settings.maxTokenBytes,
    });
  }

  static _settings(options = {}) {
    const app = activeApplication(options);
    return app && applicationSettings.has(app) ? applicationSettings.get(app) : globalSettings;
  }

  static _supportRuntime(options = {}) {
    const app = activeApplication(options);
    return app && applicationSupportRuntimes.has(app) ? applicationSupportRuntimes.get(app) : globalSupportRuntime;
  }

  static _secret(options = {}, settings = this._settings(options)) {
    const app = activeApplication(options);
    const secret = options.secret
      ?? options.key
      ?? (app && applicationSecrets.has(app) ? applicationSecrets.get(app) : undefined)
      ?? this.secret;
    if (secret == null || secret === '') {
      throw new LegacyAdapterError('JWT secret is required.', { code: 'SUPPORT_LEGACY_JWT_SECRET_REQUIRED' });
    }
    const fallback = secret === FALLBACK_SECRET;
    if (fallback) {
      if (settings.rejectFallbackSecret === true || settings.fallbackSecret === false) {
        throw new LegacyAdapterError('The built-in RawNode Support JWT fallback secret is forbidden by the active profile.', { code: 'SUPPORT_LEGACY_JWT_FALLBACK_SECRET_FORBIDDEN' });
      }
      onceWarning(
        'support-legacy-jwt-fallback-secret',
        'RawNode Support Jwt is using its compatibility fallback secret. Configure JWT_SECRET or APP_KEY before production.',
        { code: 'RAWNODE_SUPPORT_JWT_FALLBACK_SECRET' },
      );
    }
    return secret;
  }

  static _assertTokenSize(token, settings = this._settings()) {
    if (typeof token !== 'string') throw new LegacyAdapterError('JWT must be a string.', { code: 'SUPPORT_LEGACY_JWT_TYPE' });
    if (byteLength(token) > settings.maxTokenBytes) {
      throw new LegacyAdapterError(`JWT exceeds ${settings.maxTokenBytes} bytes.`, { code: 'SUPPORT_LEGACY_JWT_TOO_LARGE', status: 413 });
    }
  }

  static _assertSegmentSize(segment, maximum, kind) {
    if (byteLength(segment) > maximum) {
      throw new LegacyAdapterError(`JWT ${kind} exceeds ${maximum} bytes.`, { code: `SUPPORT_LEGACY_JWT_${kind.toUpperCase()}_TOO_LARGE`, status: 413 });
    }
  }

  static _assertEnabled(options = {}, settings = this._settings(options)) {
    if (settings.enabled === false) {
      throw new LegacyAdapterError('Legacy RawNode Support JWT adapter is disabled.', { code: 'SUPPORT_LEGACY_JWT_DISABLED' });
    }
  }

  static _record(operation, payload = {}, options = {}, settings = this._settings(options)) {
    if (settings.diagnostics === false) return;
    const runtime = this._supportRuntime(options);
    if (runtime?.legacy?.jwt) runtime.legacy.jwt[operation] = (runtime.legacy.jwt[operation] || 0) + 1;
    runtime?.metrics?.increment?.('legacy_jwt_operations_total', {
      operation,
      result: payload.ok === undefined ? 'unknown' : payload.ok ? 'ok' : 'failed',
    });
    runtime?.recorder?.record?.(`legacy:jwt:${operation}`, payload);
  }
}

function parseJsonSegment(segment, kind) {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new LegacyAdapterError(`JWT ${kind} is not valid base64url.`, { code: `SUPPORT_LEGACY_JWT_${kind.toUpperCase()}_ENCODING_INVALID` });
  }
  try {
    const value = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${kind} must be an object`);
    return value;
  } catch (cause) {
    throw new LegacyAdapterError(`JWT ${kind} is not valid JSON.`, { cause, code: `SUPPORT_LEGACY_JWT_${kind.toUpperCase()}_JSON_INVALID` });
  }
}

function validateClaims(payload, options) {
  const now = Number(options.clockTimestamp ?? Math.floor(Date.now() / 1000));
  const tolerance = Math.max(0, Number(options.clockTolerance) || 0);
  if (payload.exp != null && (!Number.isFinite(Number(payload.exp)) || now >= Number(payload.exp) + tolerance)) {
    throw new LegacyAdapterError('JWT has expired.', { code: 'SUPPORT_LEGACY_JWT_EXPIRED', status: 401 });
  }
  if (payload.nbf != null && (!Number.isFinite(Number(payload.nbf)) || now + tolerance < Number(payload.nbf))) {
    throw new LegacyAdapterError('JWT is not active yet.', { code: 'SUPPORT_LEGACY_JWT_NOT_ACTIVE', status: 401 });
  }
  if (options.issuer != null && payload.iss !== options.issuer) {
    throw new LegacyAdapterError('JWT issuer is invalid.', { code: 'SUPPORT_LEGACY_JWT_ISSUER_INVALID', status: 401 });
  }
  if (options.subject != null && payload.sub !== options.subject) {
    throw new LegacyAdapterError('JWT subject is invalid.', { code: 'SUPPORT_LEGACY_JWT_SUBJECT_INVALID', status: 401 });
  }
  if (options.audience != null) {
    const expected = Array.isArray(options.audience) ? options.audience : [options.audience];
    const actual = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!expected.some((value) => actual.includes(value))) {
      throw new LegacyAdapterError('JWT audience is invalid.', { code: 'SUPPORT_LEGACY_JWT_AUDIENCE_INVALID', status: 401 });
    }
  }
}

function cleanRuntimeOptions(options) {
  const output = { ...options };
  for (const key of ['runtime', 'app', 'application', 'safe', 'throw']) delete output[key];
  return output;
}

export default Jwt;
