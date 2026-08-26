'use strict';

import { sign as signToken } from '../signer.js';
import { verify as verifyToken, verifySafe as verifyTokenSafe } from '../verifier.js';
import { TokenPolicyRegistry } from '../policy/TokenPolicy.js';
import { resolveCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import { KeyRing } from '../keys/KeyRing.js';
import { RevocationManager } from '../revocation/RevocationManager.js';
import { JwtMetrics } from '../observability/JwtMetrics.js';
import { JwtAudit } from '../observability/JwtAudit.js';
import { JwtContext } from '../observability/JwtContext.js';
import { authenticate } from '../middleware/auth.js';
import { TokenBuilder } from '../fluent/TokenBuilder.js';
import { VerificationBuilder } from '../fluent/VerificationBuilder.js';
import { JWTConfigurationError } from '../utils/errors.js';
import { getKeyCacheMetrics } from '../utils/key-cache.js';

function isOptionsObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).length === 0) return true;
  const keys = [
    'key', 'alg', 'algorithm', 'algorithms', 'tokenProfile', 'profile', 'purpose',
    'issuer', 'audience', 'subject', 'jwtid', 'nonce', 'maxAge', 'expiresIn',
    'notBefore', 'noTimestamp', 'clockTimestamp', 'clockTolerance', 'requiredClaims',
    'claimSchema', 'validators', 'header', 'kid', 'keyid', 'complete', 'structured',
    'returnMetadata', 'signal', 'deadlineMs', 'compatibility', 'cache',
    'revocationManager', 'isRevoked', 'revocationPrefix', 'revocationRequired',
    'crypto', 'nonBlocking', 'externalSigner', 'mutatePayload', 'maxTokenBytes',
    'maxHeaderBytes', 'maxPayloadBytes', 'maxSignatureBytes', 'strictBase64Url',
  ];
  return keys.some((key) => Object.prototype.hasOwnProperty.call(value, key));
}

export class JwtRuntime {
  constructor(options = {}) {
    this.compatibility = resolveCompatibilityProfile(options.compatibility || options.profile || 'v1', options.compatibilityOverrides || {});
    this.policies = options.policies instanceof TokenPolicyRegistry ? options.policies : new TokenPolicyRegistry(options.policies || {});
    this.events = options.events || null;
    this.logger = options.logger || null;
    this.metrics = options.metrics instanceof JwtMetrics ? options.metrics : new JwtMetrics(typeof options.metrics === 'object' ? options.metrics : { enabled: options.metrics !== false });
    this.audit = options.audit instanceof JwtAudit ? options.audit : new JwtAudit({ ...(typeof options.audit === 'object' ? options.audit : {}), events: this.events, logger: this.logger });
    this.keyRing = options.keyRing instanceof KeyRing ? options.keyRing : options.keys ? new KeyRing(options.keys, { name: options.keyRingName, events: this.events }) : null;
    this.signKey = options.signKey ?? options.signingKey ?? options.key ?? this.keyRing;
    this.verifyKey = options.verifyKey ?? options.verificationKey ?? options.key ?? this.keyRing;
    this.revocation = options.revocation instanceof RevocationManager
      ? options.revocation
      : options.cache || options.revocation?.cache
        ? new RevocationManager({ ...(options.revocation || {}), cache: options.revocation?.cache || options.cache, events: this.events, redis: options.redis, failClosed: options.revocation?.failClosed ?? this.compatibility.failClosedRevocation })
        : null;
    this.defaults = Object.freeze({ ...(options.defaults || {}) });
    this.signDefaults = Object.freeze({ ...(options.sign || options.signDefaults || {}) });
    this.verifyDefaults = Object.freeze({ ...(options.verify || options.verifyDefaults || {}) });
    this.plugins = [];
    this.resources = new Set();
    this.closed = false;
  }

  use(plugin) {
    if (!plugin || typeof plugin !== 'object') throw new JWTConfigurationError('JWT plugin must be an object');
    this.plugins.push(plugin);
    plugin.register?.(this);
    return this;
  }

  registerResource(resource) { if (resource) this.resources.add(resource); return resource; }

  profile(name, options) {
    if (options !== undefined) {
      this.policies.register(name, options, { replace: true });
      return this;
    }
    this.policies.get(name);
    return new ScopedJwtRuntime(this, name);
  }

  token(payload = {}, options = {}) { return new TokenBuilder(this, payload, options); }
  verifier(token, options = {}) { return new VerificationBuilder(this, token, options); }
  authenticate(options = {}) { return authenticate({ ...options, runtime: this, compatibilityProfile: options.compatibilityProfile || this.compatibility }); }
  runWithContext(context, callback, ...args) { return JwtContext.run(context, callback, ...args); }
  context() { return JwtContext.current(); }

  async sign(payload, keyOrOptions = {}, maybeOptions = {}) {
    this._assertOpen();
    let key = this.signKey;
    let options;
    if (arguments.length === 1) {
      options = {};
    } else if (arguments.length >= 3 || !isOptionsObject(keyOrOptions)) {
      key = keyOrOptions ?? key;
      options = maybeOptions || {};
    } else {
      options = keyOrOptions || {};
      key = options.key ?? key;
    }
    const effective = this._options('sign', options);
    const stop = this.metrics.timer('sign', { policy: effective.tokenProfile || effective.purpose || 'general', algorithm: effective.alg || effective.algorithm || 'default' });
    try {
      await this._hook('beforeSign', { payload, key, options: effective });
      const result = await signToken(payload, key, effective);
      stop(null, { algorithm: result?.alg || effective.alg || effective.algorithm || 'default' });
      this.audit.emit('jwt:sign:succeeded', { alg: result?.alg || effective.alg || effective.algorithm, kid: result?.kid, policy: effective.tokenProfile });
      await this._hook('afterSign', { payload, key, options: effective, result });
      return result;
    } catch (error) {
      stop(error, { algorithm: effective.alg || effective.algorithm || 'default' });
      this.audit.emit('jwt:sign:failed', { code: error?.code, policy: effective.tokenProfile });
      await this._hook('signError', { payload, key, options: effective, error }, true);
      throw error;
    }
  }

  async verify(token, keyOrOptions = {}, maybeOptions = {}) {
    this._assertOpen();
    let key = this.verifyKey;
    let options;
    if (arguments.length === 1) {
      options = {};
    } else if (arguments.length >= 3 || !isOptionsObject(keyOrOptions)) {
      key = keyOrOptions ?? key;
      options = maybeOptions || {};
    } else {
      options = keyOrOptions || {};
      key = options.key ?? key;
    }
    const effective = this._options('verify', options);
    const stop = this.metrics.timer('verify', { policy: effective.tokenProfile || effective.purpose || 'general' });
    try {
      await this._hook('beforeVerify', { token, key, options: effective });
      const result = await verifyToken(token, key, effective);
      const alg = result?.algorithm || result?.header?.alg || 'unknown';
      stop(null, { algorithm: alg });
      this.audit.emit('jwt:verify:succeeded', { alg, kid: result?.kid || result?.header?.kid, policy: effective.tokenProfile });
      await this._hook('afterVerify', { token, key, options: effective, result });
      return result;
    } catch (error) {
      stop(error);
      this.audit.emit('jwt:verify:failed', { code: error?.code, policy: effective.tokenProfile });
      await this._hook('verifyError', { token, key, options: effective, error }, true);
      throw error;
    }
  }

  async verifySafe(token, keyOrOptions = {}, maybeOptions = {}) {
    try { return { ok: true, value: await this.verify(token, keyOrOptions, maybeOptions) }; }
    catch (error) { return { ok: false, error }; }
  }

  createSigner(key = this.signKey, defaults = {}) {
    const runtime = this;
    const compiled = async function compiledSigner(payload, options = {}) { return await runtime.sign(payload, key, { ...defaults, ...options }); };
    compiled.token = (payload = {}, options = {}) => runtime.token(payload, { ...defaults, ...options, key });
    compiled.warmup = async () => runtime.keyRing?.warmup?.({ ...runtime._options('sign', defaults) });
    return compiled;
  }

  createVerifier(key = this.verifyKey, defaults = {}) {
    const runtime = this;
    const compiled = async function compiledVerifier(token, options = {}) { return await runtime.verify(token, key, { ...defaults, ...options }); };
    compiled.safe = async (token, options = {}) => await runtime.verifySafe(token, key, { ...defaults, ...options });
    compiled.builder = (token, options = {}) => runtime.verifier(token, { ...defaults, ...options, key });
    compiled.warmup = async () => runtime.keyRing?.warmup?.({ ...runtime._options('verify', defaults) });
    return compiled;
  }

  async warmup(options = {}) {
    const results = {};
    if (this.keyRing) results.keyRing = await this.keyRing.warmup({ ...this.defaults, ...options });
    for (const resource of this.resources) if (typeof resource.warmup === 'function') results[resource.constructor?.name || `resource${Object.keys(results).length}`] = await resource.warmup();
    return results;
  }

  health() {
    const resources = [];
    for (const resource of this.resources) if (typeof resource.health === 'function') resources.push(resource.health());
    const keyRing = this.keyRing?.health?.() || null;
    const revocation = this.revocation?.health?.() || null;
    const ready = !this.closed
      && (keyRing?.ready !== false)
      && (revocation?.ready !== false)
      && resources.every((status) => status.ready !== false);
    return {
      ready,
      live: !this.closed,
      closed: this.closed,
      compatibility: this.compatibility.name,
      keyRing,
      revocation,
      resources,
      policies: this.policies.names(),
    };
  }

  snapshot() {
    return {
      health: this.health(),
      metrics: this.metrics.snapshot(),
      audit: this.audit.snapshot(),
      keyRing: this.keyRing?.snapshot?.(),
      revocation: this.revocation?.snapshot?.(),
      keyCache: getKeyCacheMetrics(),
      policies: this.policies.snapshot(),
    };
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const resource of this.resources) {
      try { await resource.close?.(); } catch {}
    }
    for (const plugin of this.plugins) {
      try { await plugin.close?.(this); } catch {}
    }
  }

  _options(operation, options) {
    const operationDefaults = operation === 'sign' ? this.signDefaults : this.verifyDefaults;
    return {
      ...this.defaults,
      ...operationDefaults,
      ...options,
      compatibilityProfile: options.compatibilityProfile || this.compatibility,
      policyRegistry: options.policyRegistry || this.policies,
      events: options.events || this.events,
      revocationManager: options.revocationManager || (operation === 'verify' ? this.revocation : undefined),
    };
  }

  async _hook(name, context, isolate = false) {
    for (const plugin of this.plugins) {
      const hook = plugin?.[name] || plugin?.hooks?.[name];
      if (typeof hook !== 'function') continue;
      try { await hook.call(plugin, context, this); }
      catch (error) { if (!isolate) throw error; }
    }
  }

  _assertOpen() { if (this.closed) throw new JWTConfigurationError('JwtRuntime is closed'); }
}

class ScopedJwtRuntime {
  constructor(runtime, profile) { this.runtime = runtime; this.name = profile; }
  token(payload = {}, options = {}) { return this.runtime.token(payload, { ...options, tokenProfile: this.name }); }
  verifier(token, options = {}) { return this.runtime.verifier(token, { ...options, tokenProfile: this.name }); }
  sign(payload, keyOrOptions = {}, maybeOptions = {}) {
    if (arguments.length >= 3 || !isOptionsObject(keyOrOptions)) return this.runtime.sign(payload, keyOrOptions, { ...maybeOptions, tokenProfile: this.name });
    return this.runtime.sign(payload, { ...keyOrOptions, tokenProfile: this.name });
  }
  verify(token, keyOrOptions = {}, maybeOptions = {}) {
    if (arguments.length >= 3 || !isOptionsObject(keyOrOptions)) return this.runtime.verify(token, keyOrOptions, { ...maybeOptions, tokenProfile: this.name });
    return this.runtime.verify(token, { ...keyOrOptions, tokenProfile: this.name });
  }
  verifySafe(token, keyOrOptions = {}, maybeOptions = {}) {
    if (arguments.length >= 3 || !isOptionsObject(keyOrOptions)) return this.runtime.verifySafe(token, keyOrOptions, { ...maybeOptions, tokenProfile: this.name });
    return this.runtime.verifySafe(token, { ...keyOrOptions, tokenProfile: this.name });
  }
}

export function createJwtRuntime(options = {}) { return new JwtRuntime(options); }
export default JwtRuntime;
