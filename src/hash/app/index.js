'use strict';

import * as crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { Hash } from '../hash/index.js';
import { constantTimeEqualOwned, randomBytesAsync, toOwnedBuffer, zeroize } from '../enc/Encoding.js';
import { deepMerge } from '../internal/value.js';

const DEFAULTS = Object.freeze({
  passwordHash: {
    algorithm: 'pbkdf2',
    pbkdf2: { iterations: 100_000, keylen: 64, digest: 'sha512' },
    scryptOptions: { N: 16_384, r: 8, p: 1, keylen: 64 },
  },
  token: { byteLength: 32, expiration: 3600, nearExpirationThreshold: 300 },
  uuid: {},
  slug: { delimiter: '-', regex: /[\s\W-]+/g, trimRegex: /^-+|-+$/g },
  hmac: { algorithm: 'sha256' },
  stream: { hashAlgorithm: 'sha256' },
  retry: { attempts: 3, delay: 100, backoffFn: (attempt, delay) => delay * (2 ** attempt), retryAll: false },
  audit: { enabled: true },
  compatibility: { unsafeAuditPayloads: false, allowLegacyHmacAlgorithms: true },
  executionMode: 'worker',
});

export class LegacyHash extends Hash {
  constructor(options = {}) {
    const policy = options.policy || {
      default: 'scrypt',
      scrypt: { ln: 15, r: 8, p: 1, dkLen: 32, saltLen: 16 },
      pbkdf2: { iter: 310_000, dkLen: 32, digest: 'sha256', saltLen: 16 },
    };
    super({ ...options, profile: options.profile || 'app-v1', policy });
    this.options = deepMerge(this.options, mergeLegacyOptions(options));
    this.plugins = [];
    this._appHooks = Object.fromEntries([
      'beforeHash', 'afterHash', 'beforeVerify', 'afterVerify', 'onRehash',
      'onSum', 'onHmac', 'onError',
    ].map((name) => [name, []]));
    this._appMetrics = {
      hash_password_total: Object.create(null),
      hash_verify_total: Object.create(null),
      hash_sum_total: Object.create(null),
      hash_hmac_total: Object.create(null),
      hash_duration_seconds: Object.create(null),
      hash_errors_total: Object.create(null),
    };
    this.logger = typeof options.logger === 'function'
      ? (event, payload) => options.logger(event, this.options.compatibility.unsafeAuditPayloads ? payload : this.runtime.audit.redact(payload))
      : (event, payload) => {
          if (!this.options.audit.enabled) return;
          this.emit(event, this.options.compatibility.unsafeAuditPayloads ? payload : this.runtime.audit.redact(payload));
        };
    this._installLegacyMetricBridges();
    this.logger('audit:configurationChanged', { timestamp: new Date().toISOString(), oldConfig: null, newConfig: this.options });
  }

  _installLegacyMetricBridges() {
    this.on('hash:password', (payload = {}) => {
      const algorithm = payload.algo || payload.algorithm || 'unknown';
      this._bumpMetric('hash_password_total', `${algorithm}:ok`);
      this._recordDuration('hash_password', algorithm, payload.durationMs);
    });
    this.on('verify:password', (payload = {}) => {
      const algorithm = payload.algo || payload.algorithm || 'unknown';
      this._bumpMetric('hash_verify_total', `${algorithm}:${payload.ok ? 'ok' : 'mismatch'}`);
      this._recordDuration('hash_verify', algorithm, payload.durationMs);
    });
    this.on('sum', (payload = {}) => {
      const algorithm = payload.algo || payload.algorithm || 'unknown';
      this._bumpMetric('hash_sum_total', `${algorithm}:${payload.source || 'buffer'}`);
      this._recordDuration('hash_sum', algorithm, payload.durationMs);
    });
    this.on('hmac:sign', (payload = {}) => {
      const algorithm = payload.algo || payload.algorithm || 'unknown';
      this._bumpMetric('hash_hmac_total', `${algorithm}:ok`);
      this._recordDuration('hash_hmac', algorithm, payload.durationMs);
    });
    this.on('hmac:verify', (payload = {}) => {
      const algorithm = payload.algo || payload.algorithm || 'unknown';
      this._bumpMetric('hash_hmac_total', `${algorithm}:${payload.ok ? 'ok' : 'mismatch'}`);
      this._recordDuration('hash_hmac', algorithm, payload.durationMs);
    });
  }

  hooks(handlers) {
    if (!handlers || typeof handlers !== 'object') return this;
    for (const name of Object.keys(this._appHooks)) {
      const input = handlers[name];
      if (input == null) continue;
      const values = Array.isArray(input) ? input : [input];
      for (const handler of values) {
        if (typeof handler !== 'function') continue;
        const wrapped = (payload) => handler(payload, this);
        this._appHooks[name].push({ original: handler, wrapped });
        this.hookBus.on(name, wrapped);
      }
    }
    return this;
  }

  _runHook(name, payload) {
    return this.hookBus.dispatchSync(name, payload, this);
  }

  _bumpMetric(bucket, key) {
    const target = this._appMetrics[bucket];
    if (!target) return;
    target[key] = (target[key] || 0) + 1;
  }

  _recordDuration(operation, algorithm, durationMs) {
    const seconds = Math.max(0, Number(durationMs) || 0) / 1000;
    const key = `${operation}:${algorithm}`;
    const target = this._appMetrics.hash_duration_seconds;
    const current = target[key];
    if (!current) target[key] = { count: 1, sum: seconds, min: seconds, max: seconds };
    else {
      current.count++;
      current.sum += seconds;
      current.min = Math.min(current.min, seconds);
      current.max = Math.max(current.max, seconds);
    }
  }

  _observeDuration(operation, algorithm, startedHr) {
    this._recordDuration(operation, algorithm, this._msSince(startedHr));
  }

  _msSince(startedHr) {
    if (typeof startedHr === 'bigint') return Number(process.hrtime.bigint() - startedHr) / 1e6;
    return Math.max(0, Date.now() - Number(startedHr || Date.now()));
  }

  supportedAlgos() {
    return this.digestService.supportedAlgorithms().slice();
  }

  stats() {
    return {
      policy: this.policy,
      counters: {
        hash_password_total: { ...this._appMetrics.hash_password_total },
        hash_verify_total: { ...this._appMetrics.hash_verify_total },
        hash_sum_total: { ...this._appMetrics.hash_sum_total },
        hash_hmac_total: { ...this._appMetrics.hash_hmac_total },
        hash_errors_total: { ...this._appMetrics.hash_errors_total },
      },
      durations: Object.fromEntries(Object.entries(this._appMetrics.hash_duration_seconds).map(([key, value]) => [key, { ...value }])),
    };
  }

  async hashAndCompare(password, storedHash) {
    requirePassword(password, 'hashAndCompare');
    requireColonHash(storedHash, 'hashAndCompare');
    const valid = await this.verifyPasswordAsync(password, storedHash);
    if (!valid) return { valid: false, rehashed: false };
    if (!this.needsRehash(storedHash)) return { valid: true, rehashed: false };
    const newHash = await this.createPasswordHashAsync(password);
    this.emit('passwordRehashedAsync', { oldHash: storedHash, newHash });
    this.logger('audit:passwordRehash', { method: 'async', oldHash: storedHash, newHash, timestamp: new Date().toISOString() });
    return { valid: true, rehashed: true, newHash };
  }

  updateConfiguration(configuration) {
    if (!configuration || typeof configuration !== 'object') throw new TypeError('updateConfiguration: newConfig must be a non-null object');
    const oldConfig = this.options;
    this.options = mergeLegacyOptions(deepMerge(this.options, configuration));
    const modernPolicy = configuration.policy || configuration.passwordHash?.policy;
    if (modernPolicy) super.updateConfiguration({ policy: modernPolicy });
    if (configuration.pepper !== undefined) this.setPepper(configuration.pepper, configuration.pepperId || 'legacy');
    this.logger('audit:configurationChanged', { timestamp: new Date().toISOString(), oldConfig, newConfig: this.options });
    return this;
  }

  registerPlugin(plugin) {
    if (typeof plugin !== 'function') throw new TypeError('registerPlugin: plugin must be a function');
    const result = plugin(this);
    this.plugins.push({ plugin, dispose: typeof result === 'function' ? result : result?.dispose });
    this.logger('audit:pluginRegistered', { pluginName: plugin.name || 'anonymous', timestamp: new Date().toISOString() });
    return this;
  }

  unregisterPlugin(plugin) {
    if (typeof plugin !== 'function') throw new TypeError('unregisterPlugin: plugin must be a function');
    const index = this.plugins.findIndex((entry) => entry.plugin === plugin);
    if (index < 0) return false;
    const [entry] = this.plugins.splice(index, 1);
    try { entry.dispose?.(); } catch {}
    this.logger('audit:pluginUnregistered', { pluginName: plugin.name || 'anonymous', timestamp: new Date().toISOString() });
    return true;
  }

  setAlgorithm(type, algorithm) {
    if (!['password', 'hmac', 'stream'].includes(type)) throw new TypeError("setAlgorithm: type must be 'password', 'hmac', or 'stream'");
    if (typeof algorithm !== 'string' || !algorithm) throw new TypeError('setAlgorithm: algorithm must be a non-empty string');
    if (type === 'password') this.options.passwordHash.algorithm = algorithm;
    if (type === 'hmac') this.options.hmac.algorithm = algorithm;
    if (type === 'stream') this.options.stream.hashAlgorithm = algorithm;
    this.logger('audit:configurationChanged', { timestamp: new Date().toISOString(), updatedAlgorithm: { type, algorithm } });
    return this;
  }

  async _retryOperation(operation, attempts = this.options.retry.attempts, delay = this.options.retry.delay) {
    let lastError;
    const maximum = Math.max(1, Number(attempts) || 1);
    for (let attempt = 0; attempt < maximum; attempt++) {
      try { return await operation(); }
      catch (error) {
        lastError = error;
        this.logger('audit:operationError', { code: error?.code, message: error?.message, attempt: attempt + 1, timestamp: new Date().toISOString() });
        const retryable = this.options.retry.retryAll === true || error?.retryable === true || ['HASH_WORKER_ERROR', 'HASH_WORKER_POOL_FULL'].includes(error?.code);
        if (!retryable || attempt >= maximum - 1) break;
        const backoff = this.options.retry.backoffFn(attempt, delay);
        await new Promise((resolve) => { const timer = setTimeout(resolve, backoff); timer.unref?.(); });
      }
    }
    throw lastError;
  }

  async _offloadPBKDF2({ password, salt, iterations, keylen, digest }) {
    const passwordBuffer = toOwnedBuffer(password);
    const saltBuffer = toOwnedBuffer(salt);
    let derived;
    try {
      derived = await this.runtime.derive({
        algorithm: 'pbkdf2', password: passwordBuffer, salt: saltBuffer,
        params: { iter: iterations, dkLen: keylen, digest },
      }, { mode: 'worker', operation: 'legacy.pbkdf2', bytes: passwordBuffer.length + saltBuffer.length });
      return derived.toString('hex');
    } finally { zeroize(passwordBuffer, saltBuffer, derived); }
  }

  async createPasswordHash(password) {
    requirePassword(password, 'createPasswordHash');
    const { iterations, keylen, digest } = this.options.passwordHash.pbkdf2;
    const salt = (await randomBytesAsync(16)).toString('hex');
    const derived = await this._offloadPBKDF2({ password, salt, iterations, keylen, digest });
    const result = `${iterations}:${keylen}:${digest}:${salt}:${derived}`;
    this.emit('passwordHashed', { hash: result });
    return result;
  }

  compare(password, storedHash) { return this.verifyPassword(password, storedHash); }

  async createPasswordHashAsync(password) {
    requirePassword(password, 'createPasswordHashAsync');
    const config = this.options.passwordHash;
    const saltText = (await randomBytesAsync(16)).toString('hex');
    const passwordBuffer = toOwnedBuffer(password);
    const saltBuffer = Buffer.from(saltText, 'utf8');
    let derived;
    try {
      if (config.algorithm === 'scrypt') {
        const { N, r, p, keylen } = config.scryptOptions;
        derived = await this._retryOperation(() => this.runtime.derive({ algorithm: 'scrypt', password: passwordBuffer, salt: saltBuffer, params: { N, ln: Math.log2(N), r, p, dkLen: keylen } }, { mode: this.options.executionMode, operation: 'legacy.scrypt', bytes: passwordBuffer.length + saltBuffer.length }));
        const result = ['scrypt', N, r, p, keylen, saltText, derived.toString('hex')].join(':');
        this.emit('passwordHashedAsync', { hash: result });
        return result;
      }
      const { iterations, keylen, digest } = config.pbkdf2;
      derived = await this._retryOperation(() => this.runtime.derive({ algorithm: 'pbkdf2', password: passwordBuffer, salt: saltBuffer, params: { iter: iterations, dkLen: keylen, digest } }, { mode: this.options.executionMode, operation: 'legacy.pbkdf2', bytes: passwordBuffer.length + saltBuffer.length }));
      const result = [iterations, keylen, digest, saltText, derived.toString('hex')].join(':');
      this.emit('passwordHashedAsync', { hash: result });
      return result;
    } finally { zeroize(passwordBuffer, saltBuffer, derived); }
  }

  async verifyPassword(password, storedHash) {
    requirePassword(password, 'verifyPassword');
    requireColonHash(storedHash, 'verifyPassword');
    let valid = false;
    try {
      const parsed = this.runtime.legacy.parse(storedHash);
      if (parsed.format !== 'legacy-pbkdf2-v1') return false;
      const result = await this.runtime.password.verify(password, storedHash, { universal: true, softFailErrors: true });
      valid = result.ok;
    } catch { valid = false; }
    this.logger('audit:passwordVerification', { method: 'async', outcome: valid ? 'success' : 'failure', timestamp: new Date().toISOString() });
    this.emit('passwordVerified', { valid });
    return valid;
  }

  async verify(password, storedHash) { return this.verifyPassword(password, storedHash); }

  async verifyPasswordAsync(password, storedHash) {
    requirePassword(password, 'verifyPasswordAsync');
    requireColonHash(storedHash, 'verifyPasswordAsync');
    let valid = false;
    try {
      const result = await this.runtime.password.verify(password, storedHash, { universal: true, softFailErrors: true });
      valid = result.ok;
    } catch { valid = false; }
    this.logger('audit:passwordVerification', { method: 'async', outcome: valid ? 'success' : 'failure', timestamp: new Date().toISOString() });
    this.emit('passwordVerifiedAsync', { valid });
    return valid;
  }

  needsRehash(storedHash, policy = undefined) {
    if (typeof storedHash !== 'string') return false;
    if (storedHash.startsWith('$')) return super.needsRehash(storedHash, policy);
    try {
      const parsed = this.runtime.legacy.parse(storedHash);
      const config = this.options.passwordHash;
      if (parsed.format === 'legacy-scrypt-v1') {
        const desired = config.scryptOptions;
        return config.algorithm !== 'scrypt' || parsed.params.N !== desired.N || parsed.params.r !== desired.r || parsed.params.p !== desired.p || parsed.params.keyLen !== desired.keylen;
      }
      if (parsed.format === 'legacy-pbkdf2-v1') {
        const desired = config.pbkdf2;
        return config.algorithm !== 'pbkdf2' || parsed.params.iter < desired.iterations || parsed.params.keyLen !== desired.keylen || parsed.params.digest !== desired.digest;
      }
      return true;
    } catch { return false; }
  }

  async verifyAndRehashPassword(password, storedHash) {
    const valid = await this.verifyPassword(password, storedHash);
    if (!valid) return { valid: false, rehashed: false };
    if (!this.needsRehash(storedHash)) return { valid: true, rehashed: false };
    const newHash = await this.createPasswordHash(password);
    this.emit('passwordRehashed', { oldHash: storedHash, newHash });
    this.logger('audit:passwordRehash', { method: 'async', oldHash: storedHash, newHash, timestamp: new Date().toISOString() });
    return { valid: true, rehashed: true, newHash };
  }

  async verifyAndRehashPasswordAsync(password, storedHash) {
    const valid = await this.verifyPasswordAsync(password, storedHash);
    if (!valid) return false;
    let rehashed = false;
    let newHash = storedHash;
    if (this.needsRehash(storedHash)) {
      newHash = await this.createPasswordHashAsync(password);
      rehashed = true;
      this.emit('passwordRehashedAsync', { oldHash: storedHash, newHash });
      this.logger('audit:passwordRehash', { method: 'async', oldHash: storedHash, newHash, timestamp: new Date().toISOString() });
    }
    return { valid, rehashed, newHash };
  }

  generateToken(byteLength = this.options.token.byteLength) {
    if (!Number.isInteger(byteLength) || byteLength <= 0) throw new TypeError('generateToken: byteLength must be a positive integer');
    const raw = crypto.randomBytes(byteLength).toString('hex');
    const result = this.options.token.expiration
      ? { token: raw, expiresAt: new Date(Date.now() + Number(this.options.token.expiration) * 1000) }
      : raw;
    this.emit('tokenGenerated', { token: result, type: 'generic' });
    this.logger('audit:tokenUsage', { event: 'generated', token: result, timestamp: new Date().toISOString() });
    return result;
  }

  token(byteLength = this.options.token.byteLength) { return this.generateToken(byteLength); }
  generateLoginToken() { const token = this.generateToken(); this.emit('loginTokenGenerated', token); return token; }
  generateEmailVerificationToken() { const token = this.generateToken(); this.emit('emailVerificationTokenGenerated', token); return token; }
  generateTextMessageVerificationToken() { const token = this.generateToken(); this.emit('textMessageVerificationTokenGenerated', token); return token; }
  generateAccountVerificationToken() { const token = this.generateToken(); this.emit('accountVerificationTokenGenerated', token); return token; }

  verifyToken(tokenObject) {
    if (!tokenObject || typeof tokenObject !== 'object' || !tokenObject.expiresAt) {
      this.logger('audit:tokenUsage', { event: 'validated', outcome: 'valid', timestamp: new Date().toISOString() });
      return true;
    }
    const expiresAt = tokenObject.expiresAt instanceof Date ? tokenObject.expiresAt.getTime() : new Date(tokenObject.expiresAt).getTime();
    const now = Date.now();
    if (!Number.isFinite(expiresAt) || now > expiresAt) {
      this.emit('tokenExpired', tokenObject);
      this.logger('audit:tokenUsage', { event: 'validated', outcome: 'expired', timestamp: new Date().toISOString() });
      return false;
    }
    const timeLeft = expiresAt - now;
    if (timeLeft < this.options.token.nearExpirationThreshold * 1000) this.emit('tokenNearExpiration', { token: tokenObject, timeLeft });
    this.logger('audit:tokenUsage', { event: 'validated', outcome: timeLeft < this.options.token.nearExpirationThreshold * 1000 ? 'nearExpiration' : 'valid', timeLeft, timestamp: new Date().toISOString() });
    return true;
  }

  validateToken(tokenObject) { return this.verifyToken(tokenObject); }

  generateHMAC(message, key, algorithm = this.options.hmac.algorithm) {
    if (typeof message !== 'string') throw new TypeError('generateHMAC: message must be a string');
    if (typeof key !== 'string' && !Buffer.isBuffer(key)) throw new TypeError('generateHMAC: key must be a string or Buffer');
    assertLegacyAlgorithm(algorithm, this.options.compatibility.allowLegacyHmacAlgorithms);
    const signature = crypto.createHmac(algorithm, key).update(message).digest('hex');
    this.emit('hmacGenerated', { message, algorithm, signature });
    return signature;
  }

  verifyHMAC(message, key, signature, algorithm = this.options.hmac.algorithm) {
    if (typeof message !== 'string') throw new TypeError('verifyHMAC: message must be a string');
    if (typeof key !== 'string' && !Buffer.isBuffer(key)) throw new TypeError('verifyHMAC: key must be a string or Buffer');
    if (typeof signature !== 'string' || !/^[0-9a-f]+$/i.test(signature) || signature.length % 2 !== 0) throw new TypeError('verifyHMAC: signature must be a hex string');
    assertLegacyAlgorithm(algorithm, this.options.compatibility.allowLegacyHmacAlgorithms);
    const expected = Buffer.from(crypto.createHmac(algorithm, key).update(message).digest('hex'), 'hex');
    const actual = Buffer.from(signature, 'hex');
    const valid = expected.length === actual.length && constantTimeEqualOwned(expected, actual);
    this.emit('hmacVerified', { message, algorithm, signature, valid });
    return valid;
  }

  createHashStream(algorithm = this.options.stream.hashAlgorithm) {
    if (typeof algorithm !== 'string') throw new TypeError('createHashStream: algorithm must be a string');
    const digest = crypto.createHash(algorithm);
    const engine = this;
    const stream = new Transform({
      transform(chunk, encoding, callback) { digest.update(chunk); callback(null, chunk); },
      flush(callback) {
        try {
          stream.digest = digest.digest('hex');
          engine.emit('streamHashComputed', { algorithm, digest: stream.digest, timestamp: new Date().toISOString() });
          callback();
        } catch (error) { callback(error); }
      },
    });
    stream.digest = null;
    return stream;
  }

  generateUUID() { const uuid = crypto.randomUUID(); this.emit('uuidGenerated', uuid); return uuid; }

  generateSlug(text) {
    if (typeof text !== 'string') throw new TypeError('generateSlug: text must be a string');
    const { delimiter, regex, trimRegex } = this.options.slug;
    const slug = text.toLowerCase().trim().replace(regex, delimiter).replace(trimRegex, '');
    this.emit('slugGenerated', { text, slug });
    return slug;
  }

  async dispose(options = {}) {
    for (const entry of this.plugins.splice(0).reverse()) { try { await entry.dispose?.(); } catch {} }
    await super.dispose(options);
  }
}

function mergeLegacyOptions(options) {
  const merged = deepMerge(DEFAULTS, options);
  // Preserve RegExp and function defaults lost by plain-object merging.
  merged.slug.regex = options.slug?.regex || DEFAULTS.slug.regex;
  merged.slug.trimRegex = options.slug?.trimRegex || DEFAULTS.slug.trimRegex;
  merged.retry.backoffFn = typeof options.retry?.backoffFn === 'function' ? options.retry.backoffFn : DEFAULTS.retry.backoffFn;
  return merged;
}

function requirePassword(password, method) {
  if (typeof password !== 'string' || password.length === 0) throw new TypeError(`${method}: password must be a non-empty string`);
}
function requireColonHash(value, method) {
  if (typeof value !== 'string' || !value.includes(':')) throw new TypeError(`${method}: storedHash must be a colon-delimited string`);
}
function assertLegacyAlgorithm(algorithm, allowLegacy) {
  if (typeof algorithm !== 'string' || !algorithm) throw new TypeError('algorithm must be a non-empty string');
  if (!allowLegacy && algorithm !== 'sha256' && algorithm !== 'sha512') throw new TypeError('algorithm must be sha256 or sha512');
  if (!crypto.getHashes().includes(algorithm)) throw new TypeError(`Unsupported hash algorithm: ${algorithm}`);
}

export { LegacyHash as Hash };
export default LegacyHash;
