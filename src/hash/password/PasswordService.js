'use strict';

import * as crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { preprocessPassword } from './preprocess.js';
import { PasswordVerificationResult } from './PasswordVerificationResult.js';
import { constantTimeEqualOwned, randomBytesAsync, toOwnedBuffer, zeroize, b64urlDecode } from '../enc/Encoding.js';
import { hashError, normalizeHashError } from '../errors/HashError.js';

const COMPATIBILITY_PROFILES = Object.freeze(['focused-v1', 'core-v1', 'app-v1']);

export class PasswordService {
  constructor(runtime) {
    this.runtime = runtime;
  }

  async hash(password, options = {}) {
    this.runtime.ensureReady();
    const started = performance.now();
    const policy = this._creationPolicy(options);
    const driver = this.runtime.drivers.get(policy.algorithm);
    const params = this._creationParams(driver, policy, options);
    const validated = this._validate(driver, params, policy);
    const pepper = await this.runtime.keyring.resolveForHash({
      override: options.pepper,
      keyId: options.pepperKeyId,
      tenantId: options.tenantId,
      profile: policy.name,
    });
    const prepared = preprocessPassword(password, pepper, policy);
    const salt = await this._salt(options.salt, validated.saltLen, policy);
    const associatedData = options.associatedData != null ? toOwnedBuffer(options.associatedData) : undefined;
    let derived;
    const safe = { algorithm: policy.algorithm, profile: policy.name, policyVersion: policy.version, pepperKeyId: pepper.id || null };
    await this.runtime.hookBus.dispatch('beforeHash', safe, this.runtime.context(options));
    const stop = this.runtime.metrics.timer('password_duration_seconds', { operation: 'hash', algorithm: policy.algorithm, profile: policy.name });

    try {
      derived = await driver.derive(this.runtime, {
        password: prepared.message,
        salt,
        params: validated,
        secret: prepared.secret,
        associatedData,
      }, this._executionOptions(options, prepared.message.length + salt.length + (prepared.secret?.length || 0), 'password.hash'));

      const metadata = policy.includeMetadata ? {
        pv: policy.version,
        pr: policy.name,
        pm: policy.pepperMode,
        nm: encodeNormalization(policy.normalization),
        ...(pepper.id ? { kid: pepper.id } : {}),
      } : {};
      const record = this.runtime.phc.serialize({
        algorithm: policy.algorithm,
        params: validated,
        salt,
        hash: derived,
        metadata,
      }, { includeMetadata: policy.includeMetadata });

      const durationMs = performance.now() - started;
      const legacyParams = policy.algorithm === 'scrypt'
        ? { ln: validated.ln, r: validated.r, p: validated.p }
        : policy.algorithm === 'pbkdf2'
          ? { iter: validated.iter }
          : { memory: validated.memory, passes: validated.passes, parallelism: validated.parallelism };
      this.runtime.metrics.increment('password_hash_total', { algorithm: policy.algorithm, result: 'ok', profile: policy.name });
      this.runtime._observe('hash_password_total', { algo: policy.algorithm, result: 'ok' });
      this.runtime._observeDuration('hash_duration_seconds', { op: 'passwordHash', algo: policy.algorithm }, durationMs / 1000);
      stop({ result: 'ok' });
      const payload = Object.freeze({
        ...safe,
        algo: policy.algorithm,
        dkLen: derived.length,
        ...legacyParams,
        durationMs,
        saltBytes: salt.length,
        hashBytes: derived.length,
      });
      this.runtime.emitPublic('hash:password', payload);
      await this.runtime.hookBus.dispatch('afterHash', {
        ...payload,
        params: Object.freeze({ ...validated }),
        result: 'ok',
      }, this.runtime.context(options));
      return record;
    } catch (error) {
      const normalized = normalizeHashError(error, 'HASH_PASSWORD_HASH_FAILED', 'password.hash');
      this.runtime.metrics.increment('password_hash_total', { algorithm: policy.algorithm, result: 'error', profile: policy.name });
      this.runtime.metrics.increment('errors_total', { operation: 'password.hash', code: normalized.code });
      stop({ result: 'error' });
      await this.runtime.reportError(normalized, { operation: 'password.hash', algorithm: policy.algorithm, profile: policy.name });
      await this.runtime.hookBus.dispatch('afterHash', { ...safe, result: 'error', error: normalized }, this.runtime.context(options));
      throw normalized;
    } finally {
      zeroize(derived, salt, associatedData, prepared.message, prepared.secret);
      this.runtime.keyring.release(pepper);
    }
  }

  /** Exact verification is used by the original focused/core/app surfaces. */
  async verifyExact(password, record, options = {}) {
    return this._verify(password, record, { ...options, universal: false });
  }

  /** Universal verification accepts every released RawNode hash format. */
  async verify(password, record, options = {}) {
    return this._verify(password, record, { ...options, universal: options.universal !== false });
  }

  async check(password, record, options = {}) {
    return (await this.verify(password, record, options)).ok;
  }

  async verifyAndUpgrade(password, record, options = {}) {
    const result = await this.verify(password, record, options);
    if (!result.ok || !result.needsRehash) return result;
    const upgradedHash = await this.hash(password, {
      ...options,
      profile: options.upgradeProfile || options.profile || this.runtime.profileName,
      policy: options.upgradePolicy,
      pepper: options.upgradePepper,
    });
    return new PasswordVerificationResult({ ...result, upgradedHash });
  }

  needsRehash(record, options = {}) {
    const parsed = this.runtime.inspector.parse(record);
    const desired = this.runtime.resolvePolicy(options.policy || options.profile || this.runtime.profileName, options.policyOverrides);
    return this.rehashReasons(parsed, desired).length > 0;
  }

  explainNeedsRehash(record, options = {}) {
    const parsed = this.runtime.inspector.parse(record);
    const desired = this.runtime.resolvePolicy(options.policy || options.profile || this.runtime.profileName, options.policyOverrides);
    const reasons = this.rehashReasons(parsed, desired);
    return Object.freeze({ needsRehash: reasons.length > 0, reasons: Object.freeze(reasons), current: this.runtime.inspector.inspect(record), desired: desired.toJSON() });
  }

  inspect(record) {
    return this.runtime.inspector.inspect(record);
  }

  rehashReasons(parsed, desired, matchedProfile = null, pepperKeyId = null) {
    const reasons = [];
    if (parsed.format !== 'phc') reasons.push('legacy_format');
    if (parsed.algorithm !== desired.algorithm) reasons.push('algorithm');
    if (parsed.format === 'phc') {
      if (parsed.algorithm === 'scrypt' && desired.algorithm === 'scrypt') {
        if (parsed.params.ln < desired.scrypt.ln) reasons.push('scrypt_ln');
        if (parsed.params.r < desired.scrypt.r) reasons.push('scrypt_r');
        if (parsed.params.p < desired.scrypt.p) reasons.push('scrypt_p');
        if (parsed.params.dkLen !== desired.scrypt.dkLen) reasons.push('derived_key_length');
      } else if (parsed.algorithm === 'pbkdf2' && desired.algorithm === 'pbkdf2') {
        if (parsed.params.iter < desired.pbkdf2.iter) reasons.push('pbkdf2_iterations');
        if (parsed.params.dkLen !== desired.pbkdf2.dkLen) reasons.push('derived_key_length');
      } else if (parsed.algorithm === 'argon2id' && desired.algorithm === 'argon2id') {
        if (parsed.params.memory < desired.argon2id.memory) reasons.push('argon2_memory');
        if (parsed.params.passes < desired.argon2id.passes) reasons.push('argon2_passes');
        if (parsed.params.parallelism < desired.argon2id.parallelism) reasons.push('argon2_parallelism');
        if (parsed.params.tagLength !== desired.argon2id.tagLength) reasons.push('derived_key_length');
      }

      if (desired.includeMetadata) {
        if ((parsed.metadata?.pv ?? 0) < desired.version) reasons.push('policy_version');
        if (parsed.metadata?.pr !== desired.name) reasons.push('profile');
        if (parsed.metadata?.pm !== desired.pepperMode) reasons.push('pepper_scheme');
        if (decodeNormalization(parsed.metadata?.nm) !== desired.normalization) reasons.push('normalization');
      }
    }

    if (matchedProfile && matchedProfile !== desired.name) reasons.push('profile');
    const primaryId = this.runtime.keyring.primaryId();
    if (primaryId && pepperKeyId && pepperKeyId !== primaryId) reasons.push('pepper_rotation');
    if (this.runtime.getFIPSOnly() && parsed.algorithm !== 'pbkdf2') reasons.push('fips_policy');
    return unique(reasons);
  }

  async _verify(password, record, options) {
    this.runtime.ensureReady();
    const started = performance.now();
    let parsed;
    try {
      parsed = this.runtime.inspector.parse(record);
      this._validateStored(parsed, options);
    } catch (error) {
      if (options.softFailMalformed === true) return new PasswordVerificationResult({ ok: false, durationMs: performance.now() - started, reasons: ['malformed_record'] });
      throw error;
    }

    const safe = { algorithm: parsed.algorithm, format: parsed.format };
    await this.runtime.hookBus.dispatch('beforeVerify', safe, this.runtime.context(options));
    const stop = this.runtime.metrics.timer('password_duration_seconds', { operation: 'verify', algorithm: parsed.algorithm, format: parsed.format });
    try {
      const matched = parsed.format === 'phc'
        ? await this._verifyPhc(password, parsed, options)
        : await this._verifyLegacy(password, parsed, options);

      if (!matched.ok) {
        this.runtime.metrics.increment('password_verify_total', { algorithm: parsed.algorithm, result: 'mismatch', format: parsed.format });
        this.runtime._observe('hash_verify_total', { algo: parsed.algorithm, result: 'mismatch' });
        const durationMs = performance.now() - started;
        this.runtime._observeDuration('hash_duration_seconds', { op: 'passwordVerify', algo: parsed.algorithm }, durationMs / 1000);
        stop({ result: 'mismatch' });
        const result = new PasswordVerificationResult({ ok: false, algorithm: parsed.algorithm, format: parsed.format, durationMs, attempts: matched.attempts });
        await this.runtime.hookBus.dispatch('afterVerify', result, this.runtime.context(options));
        const event = { algorithm: parsed.algorithm, algo: parsed.algorithm, format: parsed.format, ok: false, needsRehash: false, durationMs };
        this.runtime.emitPublic('verify:password', event);
        this.runtime.emitPublic('hash:verify', event);
        return result;
      }

      const desired = this.runtime.resolvePolicy(options.desiredPolicy || options.upgradeProfile || options.profile || this.runtime.profileName, options.policyOverrides);
      const reasons = this.rehashReasons(parsed, desired, matched.profile, matched.pepperKeyId);
      const result = new PasswordVerificationResult({
        ok: true,
        needsRehash: reasons.length > 0,
        algorithm: parsed.algorithm,
        format: parsed.format,
        profile: matched.profile,
        policyVersion: parsed.metadata?.pv ?? null,
        pepperKeyId: matched.pepperKeyId,
        durationMs: performance.now() - started,
        reasons,
        attempts: matched.attempts,
      });
      const legacyResult = result.needsRehash ? 'rehashNeeded' : 'ok';
      this.runtime.metrics.increment('password_verify_total', { algorithm: parsed.algorithm, result: result.needsRehash ? 'rehash_needed' : 'ok', format: parsed.format });
      this.runtime._observe('hash_verify_total', { algo: parsed.algorithm, result: legacyResult });
      this.runtime._observeDuration('hash_duration_seconds', { op: 'passwordVerify', algo: parsed.algorithm }, result.durationMs / 1000);
      stop({ result: result.needsRehash ? 'rehash_needed' : 'ok' });
      await this.runtime.hookBus.dispatch('afterVerify', result, this.runtime.context(options));
      const event = { algorithm: parsed.algorithm, algo: parsed.algorithm, format: parsed.format, ok: true, needsRehash: result.needsRehash, durationMs: result.durationMs };
      this.runtime.emitPublic('verify:password', event);
      this.runtime.emitPublic('hash:verify', event);
      if (result.needsRehash) {
        const rehashContext = { phc: '<redacted>', policy: desired.toJSON(), reasons: result.reasons };
        this.runtime.emitPublic('rehash:needed', rehashContext);
        await this.runtime.hookBus.dispatch('onRehash', rehashContext, this.runtime.context(options));
      }
      return result;
    } catch (error) {
      const normalized = normalizeHashError(error, 'HASH_PASSWORD_VERIFY_FAILED', 'password.verify');
      this.runtime.metrics.increment('password_verify_total', { algorithm: parsed.algorithm, result: 'error', format: parsed.format });
      this.runtime.metrics.increment('errors_total', { operation: 'password.verify', code: normalized.code });
      stop({ result: 'error' });
      await this.runtime.reportError(normalized, { operation: 'password.verify', algorithm: parsed.algorithm, format: parsed.format });
      await this.runtime.hookBus.dispatch('afterVerify', { ok: false, needsRehash: false, error: normalized, ...safe }, this.runtime.context(options));
      if (options.softFailErrors === true) return new PasswordVerificationResult({ ok: false, algorithm: parsed.algorithm, format: parsed.format, durationMs: performance.now() - started, reasons: ['verification_error'] });
      throw normalized;
    }
  }

  async _verifyPhc(password, parsed, options) {
    const profiles = this._verificationProfiles(parsed, options);
    const pepperCandidates = await this.runtime.keyring.resolveForVerify({
      override: options.pepper,
      keyId: parsed.metadata?.kid || options.pepperKeyId,
      tenantId: options.tenantId,
    });
    if (pepperCandidates.length === 0) return { ok: false, attempts: 0 };
    const maximum = options.maxVerificationAttempts ?? this.runtime.resolvePolicy(options.profile || this.runtime.profileName).limits.maxVerificationAttempts;
    let attempts = 0;
    const seen = new Set();
    try {
      for (const policy of profiles) {
        const driver = this.runtime.drivers.get(parsed.algorithm);
        const params = this._validate(driver, parsed.params, policy);
        for (const pepper of pepperCandidates) {
          const fingerprint = `${policy.normalization}|${policy.inputMode}|${policy.pepperMode}|${pepper.id || 'none'}|${pepper.sourceType || 'bytes'}|${pepper.secret?.length || 0}`;
          if (seen.has(fingerprint)) continue;
          seen.add(fingerprint);
          if (attempts >= maximum) return { ok: false, attempts };
          attempts++;
          const prepared = preprocessPassword(password, pepper, policy);
          const associatedData = options.associatedData != null ? toOwnedBuffer(options.associatedData) : undefined;
          let derived;
          try {
            derived = await driver.derive(this.runtime, {
              password: prepared.message,
              salt: parsed.salt,
              params,
              secret: prepared.secret,
              associatedData,
            }, this._executionOptions(options, prepared.message.length + parsed.salt.length + (prepared.secret?.length || 0) + (associatedData?.length || 0), 'password.verify'));
            if (constantTimeEqualOwned(derived, parsed.hash)) {
              return { ok: true, attempts, profile: policy.name, pepperKeyId: pepper.id || null };
            }
          } finally {
            zeroize(derived, associatedData, prepared.message, prepared.secret);
          }
        }
      }
      return { ok: false, attempts };
    } finally {
      this.runtime.keyring.release(pepperCandidates);
    }
  }

  async _verifyLegacy(password, parsed, options) {
    const message = toOwnedBuffer(password, { allowCoercion: true });
    let derived;
    try {
      const limits = this.runtime.resolvePolicy(options.profile || this.runtime.profileName).limits;
      if (message.length > limits.maxPasswordBytes) {
        throw hashError('OversizeError', `Password input exceeds ${limits.maxPasswordBytes} bytes`);
      }
      if (parsed.algorithm === 'pbkdf2') {
        if (parsed.params.iter > limits.pbkdf2.maxIterations) throw hashError('PolicyViolationError', 'Legacy PBKDF2 record exceeds the accepted iteration limit');
        if (!crypto.getHashes().includes(parsed.params.digest)) throw hashError('UnsupportedAlgorithmError', `Unsupported legacy PBKDF2 digest: ${parsed.params.digest}`);
        derived = await this.runtime.derive({ password: message, salt: parsed.salt, params: { iter: parsed.params.iter, dkLen: parsed.params.keyLen, digest: parsed.params.digest }, algorithm: 'pbkdf2' }, this._executionOptions(options, message.length + parsed.salt.length, 'password.verify.legacy'));
      } else {
        const defaults = options.authScrypt || this.runtime.options.legacyAuthScrypt || {};
        const N = parsed.params.N || defaults.N || 16_384;
        const r = parsed.params.r || defaults.r || 8;
        const p = parsed.params.p || defaults.p || 1;
        const ln = Math.log2(N);
        if (!Number.isInteger(ln) || ln > limits.scrypt.maxLn || r > limits.scrypt.maxR || p > limits.scrypt.maxP) throw hashError('PolicyViolationError', 'Legacy scrypt record exceeds accepted resource limits');
        derived = await this.runtime.derive({ password: message, salt: parsed.salt, params: { N, ln, r, p, dkLen: parsed.params.keyLen }, algorithm: 'scrypt' }, this._executionOptions(options, message.length + parsed.salt.length, 'password.verify.legacy'));
      }
      return { ok: constantTimeEqualOwned(derived, parsed.hash), attempts: 1, profile: parsed.format, pepperKeyId: null };
    } finally {
      zeroize(message, derived);
    }
  }

  _creationPolicy(options) {
    let policy = this.runtime.resolvePolicy(options.policy || options.profile || this.runtime.profileName, options.policyOverrides);
    const requestedAlgorithm = options.algorithm || options.algo;
    if (requestedAlgorithm) {
      const algorithm = requestedAlgorithm === 'pbkdf2-sha256' ? 'pbkdf2' : String(requestedAlgorithm);
      policy = policy.with({ algorithm });
    }
    if (this.runtime.getFIPSOnly()) policy = this.runtime.resolvePolicy('fips', options.policyOverrides);
    if (policy.fipsRequired && this.runtime.options.enforceRuntimeFips === true && !this.runtime.capabilities().runtimeFips) {
      throw hashError('HashConfigurationError', 'The selected FIPS policy requires Node.js FIPS mode');
    }
    return policy;
  }

  _creationParams(driver, policy, options) {
    const override = { ...(options.params || {}) };
    if (policy.algorithm === 'argon2id' && override.dkLen != null && override.tagLength == null) override.tagLength = override.dkLen;
    return driver.params(policy, override);
  }

  _validate(driver, params, policy) {
    const category = policy.limits[driver.name];
    return driver.validate(params, category, {
      minSaltBytes: policy.limits.minSaltBytes,
      maxSaltBytes: policy.limits.maxSaltBytes,
      maxHashBytes: policy.limits.maxHashBytes,
    });
  }

  _validateStored(parsed, options) {
    const policy = this.runtime.resolvePolicy(options.profile || this.runtime.profileName);
    if (parsed.salt.length < policy.limits.minSaltBytes || parsed.salt.length > policy.limits.maxSaltBytes) throw hashError('DecodeError', 'Stored salt length is outside accepted bounds');
    if (parsed.hash.length < policy.limits.minHashBytes || parsed.hash.length > policy.limits.maxHashBytes) throw hashError('DecodeError', 'Stored digest length is outside accepted bounds');
    if (parsed.format === 'phc') this._validate(this.runtime.drivers.get(parsed.algorithm), parsed.params, policy);
  }

  _verificationProfiles(parsed, options) {
    const names = [];
    if (parsed.metadata?.pr && this.runtime.policyRegistry.has(parsed.metadata.pr)) names.push(parsed.metadata.pr);
    if (options.profile || options.policy) {
      const explicit = this.runtime.resolvePolicy(options.policy || options.profile);
      names.push(explicit.name);
    } else {
      names.push(this.runtime.profileName);
    }
    if (options.universal !== false && !parsed.metadata?.pr) names.push(...COMPATIBILITY_PROFILES);
    if (parsed.algorithm === 'argon2id') names.unshift('argon2id');
    if (this.runtime.getFIPSOnly()) names.unshift('fips');
    return unique(names).filter((name) => this.runtime.policyRegistry.has(name)).map((name) => this.runtime.resolvePolicy(name));
  }

  async _salt(value, length, policy) {
    if (value == null) return randomBytesAsync(length, { maxBytes: policy.limits.maxSaltBytes });
    const salt = typeof value === 'string' ? b64urlDecode(value, { canonical: true }) : toOwnedBuffer(value);
    if (salt.length < policy.limits.minSaltBytes || salt.length > policy.limits.maxSaltBytes) {
      zeroize(salt);
      throw hashError('WeakParamError', `Salt must contain ${policy.limits.minSaltBytes}..${policy.limits.maxSaltBytes} bytes`);
    }
    return salt;
  }

  _executionOptions(options, bytes, operation) {
    return {
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? options.deadlineMs,
      queueTimeoutMs: options.queueTimeoutMs,
      tenantId: options.tenantId,
      priority: options.priority,
      bytes,
      operation,
      mode: options.executionMode,
    };
  }
}

function encodeNormalization(value) { return value === 'none' ? 'none' : String(value).toLowerCase(); }
function decodeNormalization(value) {
  if (value == null) return null;
  if (value === 'none') return 'none';
  return String(value).toUpperCase();
}
function unique(values) { return Array.from(new Set(values.filter(Boolean))); }

export default PasswordService;
