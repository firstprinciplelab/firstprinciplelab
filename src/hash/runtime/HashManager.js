'use strict';

import * as crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import { deepMerge, cloneValue } from '../internal/value.js';
import { hashError, normalizeHashError } from '../errors/HashError.js';
import { b64url, hex, constantTimeEqual, randomBytesSafe } from '../enc/Encoding.js';
import { CanonicalEncoder } from '../enc/CanonicalEncoder.js';
import { PolicyRegistry } from '../policy/PolicyRegistry.js';
import { HashPolicy, validatePolicy } from '../policy/HashPolicy.js';
import { PepperKeyring } from '../secrets/PepperKeyring.js';
import { PhcCodec } from '../formats/PhcCodec.js';
import { LegacyCodec } from '../formats/LegacyCodec.js';
import { HashInspector } from '../formats/HashInspector.js';
import { DriverRegistry } from '../password/drivers/DriverRegistry.js';
import { KdfScheduler } from './KdfScheduler.js';
import { KdfWorkerPool } from './KdfWorkerPool.js';
import { KdfExecutor } from './KdfExecutor.js';
import { HashMetrics } from '../observability/HashMetrics.js';
import { HashAudit } from '../observability/HashAudit.js';
import { HashHealth } from '../observability/HashHealth.js';
import { HashDiagnostics } from '../observability/HashDiagnostics.js';
import { HookBus } from '../plugins/HookBus.js';
import { PluginManager } from '../plugins/PluginManager.js';
import { PasswordService } from '../password/PasswordService.js';
import { PasswordBuilder } from '../password/PasswordBuilder.js';
import { DigestService } from '../digest/DigestService.js';
import { DigestBuilder } from '../digest/DigestBuilder.js';
import { MacService } from '../mac/MacService.js';
import { MacBuilder } from '../mac/MacBuilder.js';
import { HashScope } from './HashScope.js';

const DEFAULT_OPTIONS = Object.freeze({
  profile: 'focused-v1',
  production: process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production',
  enforceRuntimeFips: false,
  canonical: { defaultVersion: 'focused-v1' },
  digest: { maxBytes: 0, streamMaxBytes: 0, timeoutMs: 0 },
  mac: { streamMaxBytes: 0, timeoutMs: 0 },
  execution: {
    mode: 'native',
    scheduler: {
      concurrency: 4,
      maxQueue: 2048,
      maxQueuedBytes: 64 * 1024 * 1024,
      maxActivePerTenant: 4,
      queueTimeoutMs: 30_000,
      operationTimeoutMs: 120_000,
    },
    worker: { size: 2, maxPending: 2048, autoStart: false },
  },
  metrics: { enabled: true, prefix: 'rawnode_hash', maxSeries: 4096 },
  audit: { enabled: false },
  hooks: { errorPolicy: 'isolate', timeoutMs: 0, maxDepth: 16 },
  plugins: { duplicate: 'reject' },
  limits: {},
  legacyAuthScrypt: { N: 16_384, r: 8, p: 1 },
});

export class HashManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = deepMerge(DEFAULT_OPTIONS, normalizeOptions(options));
    this.profileName = String(options.profile || options.compatibilityProfile || this.options.profile || 'focused-v1');
    this.ready = true;
    this._closing = false;
    this._disposePromise = null;
    this._errorDepth = 0;
    this._fipsOnly = options.fipsOnly === true || (
      options.fipsOnly == null && typeof crypto.getFips === 'function' && crypto.getFips() === 1
    );
    this.contextStorage = options.contextStorage || new AsyncLocalStorage();

    // Permanent compatibility alias used by the historical app Hash class.
    // It deliberately points at this same canonical engine; there is no second
    // policy, pepper, scheduler, metrics, or plugin state.
    this.runtime = this;

    this.policyRegistry = options.policyRegistry || new PolicyRegistry({ profiles: options.profiles });
    this.effectivePolicy = this.policyRegistry.get(this.profileName);
    validatePolicy(this.effectivePolicy, { production: this.options.production === true });
    this.policy = createLegacyPolicy(this.effectivePolicy, options.policy || this.options.policy);

    this.metrics = options.metrics instanceof HashMetrics
      ? options.metrics
      : new HashMetrics(this.options.metrics);
    // Exact compatibility metrics for Hash#stats(); enterprise metrics remain
    // available through enterpriseStats() and prometheus().
    this._legacyMetrics = {
      counters: Object.create(null),
      durations: Object.create(null),
    };
    this.audit = options.audit instanceof HashAudit
      ? options.audit
      : new HashAudit({ ...this.options.audit, logger: options.logger || this.options.audit?.logger });
    this.hookBus = options.hookBus instanceof HookBus
      ? options.hookBus
      : new HookBus({
          ...this.options.hooks,
          onError: (error, context) => this.reportError(error, { operation: 'hook', ...context }),
        });
    this.pluginManager = options.pluginManager instanceof PluginManager
      ? options.pluginManager
      : new PluginManager(this, this.options.plugins);

    this.keyring = options.keyring instanceof PepperKeyring
      ? options.keyring
      : new PepperKeyring({
          pepper: options.pepper,
          pepperId: options.pepperId,
          keys: options.keys || options.peppers?.keys,
          primaryId: options.primaryId || options.peppers?.primaryId,
          resolver: options.pepperResolver || options.peppers?.resolver,
          maxLegacyCandidates: options.maxLegacyPepperCandidates || this.effectivePolicy.limits.maxLegacyPepperCandidates,
        });

    this.scheduler = options.scheduler instanceof KdfScheduler
      ? options.scheduler
      : new KdfScheduler(this.options.execution.scheduler);
    this.workerPool = options.workerPool instanceof KdfWorkerPool
      ? options.workerPool
      : new KdfWorkerPool(this.options.execution.worker);
    this.executor = options.executor instanceof KdfExecutor
      ? options.executor
      : new KdfExecutor({
          mode: this.options.execution.mode,
          scheduler: this.scheduler,
          workerPool: this.workerPool,
          maxScryptMemoryBytes: this.effectivePolicy.limits.scrypt.maxMemoryBytes,
        });
    this.drivers = options.drivers instanceof DriverRegistry
      ? options.drivers
      : new DriverRegistry({ drivers: options.passwordDrivers });

    const canonicalDefault = options.canonicalVersion || this.options.canonical.defaultVersion || compatibilityCanonical(this.profileName);
    this.canonical = options.canonical instanceof CanonicalEncoder
      ? options.canonical
      : new CanonicalEncoder({ defaultVersion: canonicalDefault });
    this.options.canonical.defaultVersion = canonicalDefault;

    this.phc = options.phcCodec || new PhcCodec({
      ...this.effectivePolicy.limits,
      ...this.options.limits,
    });
    this.phcCodec = this.phc;
    this.legacy = options.legacyCodec || new LegacyCodec({
      maxValueBytes: this.effectivePolicy.limits.maxLegacyValueBytes,
      ...(this.options.legacy || {}),
    });
    this.legacyCodec = this.legacy;
    this.inspector = options.inspector || new HashInspector({ phc: this.phc, legacy: this.legacy });

    this.passwordService = new PasswordService(this);
    this.digestService = new DigestService(this);
    this.macService = new MacService(this);
    this.healthService = new HashHealth(this);
    this.diagnostics = new HashDiagnostics(this);

    this.b64url = b64url;
    this.hex = hex;
    this.password = Object.freeze({
      hash: this.passwordHash.bind(this),
      make: this.make.bind(this),
      verify: this.passwordVerify.bind(this),
      check: this.check.bind(this),
      needsRehash: this.needsRehash.bind(this),
      verifyAndUpgrade: this.verifyAndUpgrade.bind(this),
      inspect: this.inspect.bind(this),
      explainNeedsRehash: this.explainNeedsRehash.bind(this),
      builder: this.passwordBuilder.bind(this),
    });
    this.hmac = Object.freeze({
      sign: this.hmacSign.bind(this),
      verify: this.hmacVerify.bind(this),
      signStream: this.hmacSignStream.bind(this),
      signEnvelope: this.signEnvelope.bind(this),
      verifyEnvelope: this.verifyEnvelope.bind(this),
      builder: this.mac.bind(this),
    });
  }

  ensureReady() {
    if (!this.ready) throw hashError('StateError', 'Hash instance is closed');
  }

  assertReady() { this.ensureReady(); }

  resolvePolicy(input = this.profileName, overrides = {}) {
    if (input instanceof HashPolicy) return Object.keys(overrides || {}).length ? input.with(overrides, { production: this.options.production }) : input;

    let base;
    let supplied = {};
    if (typeof input === 'string') {
      base = this.policyRegistry.get(input);
    } else if (input && typeof input === 'object') {
      const requested = input.name || input.profile;
      base = requested && this.policyRegistry.has(requested)
        ? this.policyRegistry.get(requested)
        : this.policyRegistry.get(this.profileName);
      supplied = input;
    } else {
      base = this.policyRegistry.get(this.profileName);
    }

    const mutable = base.name === this.profileName ? this.policy : null;
    const merged = deepMerge(
      base.toJSON(),
      mutable ? {
        algorithm: normalizeAlgorithm(mutable.default || mutable.algorithm || base.algorithm),
        scrypt: mutable.scrypt,
        pbkdf2: mutable.pbkdf2,
        argon2id: mutable.argon2id,
      } : {},
      normalizePolicyOverrides(supplied),
      normalizePolicyOverrides(overrides),
      { name: supplied.name || supplied.profile || base.name },
    );
    return new HashPolicy(merged, { production: this.options.production === true });
  }

  derive(request, options = {}) {
    this.ensureReady();
    return this.executor.derive(request, options);
  }

  context(options = {}) {
    const inherited = this.contextStorage.getStore() || {};
    return Object.freeze({
      ...inherited,
      ...(options.context && typeof options.context === 'object' ? options.context : {}),
      ...(options.requestId != null ? { requestId: String(options.requestId) } : {}),
      ...(options.tenantId != null ? { tenantId: String(options.tenantId) } : {}),
      ...(options.correlationId != null ? { correlationId: String(options.correlationId) } : {}),
    });
  }

  runWithContext(context, callback, ...args) {
    if (typeof callback !== 'function') throw new TypeError('runWithContext requires a callback');
    return this.contextStorage.run(Object.freeze({ ...(context || {}) }), callback, ...args);
  }

  emitPublic(name, payload) {
    const safePayload = this.audit.redact(payload);
    this.emit(name, safePayload);
    this.emit('operation', name, safePayload);
    return safePayload;
  }

  async reportError(error, context = {}) {
    const normalized = normalizeHashError(error, 'HASH_ERROR', context.operation);
    this.metrics.increment('errors_total', {
      operation: context.operation || 'unknown',
      code: normalized.code || normalized.name || 'Error',
    });
    this._observe('hash_errors_total', { code: normalized.code || normalized.name || 'Error' });
    this.audit.emit('hash.error', { error: normalized, ...context }, 'error');
    if (this._errorDepth >= 4) return normalized;

    this._errorDepth++;
    try {
      const safeContext = this.audit.redact(context);
      if (this.listenerCount('error') > 0) this.emit('error', normalized, safeContext);
      this.emit('hash:error', normalized, safeContext);
      await this.hookBus.dispatch('onError', { error: normalized, context: safeContext }, this.context(context));
    } catch {
      // Error reporting must never mask the original operation error.
    } finally {
      this._errorDepth--;
    }
    return normalized;
  }

  updateConfiguration(configuration = {}) {
    if (!configuration || typeof configuration !== 'object') {
      throw new TypeError('updateConfiguration requires a non-null object');
    }
    const hashConfig = configuration.hash || configuration.hashing || configuration;
    this.options = deepMerge(this.options, normalizeOptions(hashConfig));

    if (hashConfig.profile) {
      const next = this.policyRegistry.get(hashConfig.profile);
      validatePolicy(next, { production: this.options.production === true });
      this.profileName = String(hashConfig.profile);
      this.effectivePolicy = next;
      this.policy = createLegacyPolicy(next, hashConfig.policy || {});
      if (!hashConfig.canonicalVersion && !hashConfig.canonical?.defaultVersion) {
        this.canonical.defaultVersion = compatibilityCanonical(this.profileName);
        this.options.canonical.defaultVersion = this.canonical.defaultVersion;
      }
    }
    if (hashConfig.policy) {
      this.policy = createLegacyPolicy(this.effectivePolicy, deepMerge(this.policy, hashConfig.policy));
    }
    if (hashConfig.canonicalVersion || hashConfig.canonical?.defaultVersion) {
      this.canonical.defaultVersion = hashConfig.canonicalVersion || hashConfig.canonical.defaultVersion;
      this.options.canonical.defaultVersion = this.canonical.defaultVersion;
    }
    if (hashConfig.pepper !== undefined) this.setPepper(hashConfig.pepper, hashConfig.pepperId);
    const keys = hashConfig.keys || hashConfig.peppers?.keys;
    if (Array.isArray(keys)) {
      this.keyring.configure(keys, { primaryId: hashConfig.primaryId || hashConfig.peppers?.primaryId });
    }
    if (hashConfig.fipsOnly !== undefined) this.setFIPSOnly(hashConfig.fipsOnly);

    this.audit.emit('hash.configuration.updated', {
      profile: this.profileName,
      fipsOnly: this._fipsOnly,
    });
    return this;
  }

  // -----------------------------------------------------------------------
  // Original focused Hash API (kept exact and additive)
  // -----------------------------------------------------------------------

  passwordHash(password, options = {}) {
    return this.passwordService.hash(password, options);
  }

  async passwordVerify(password, storedHash, options = {}) {
    const result = await this.passwordService.verifyExact(password, storedHash, options);
    return { ok: result.ok, needsRehash: result.needsRehash };
  }

  needsRehash(storedHash, policyOrOptions = {}) {
    const options = looksLikeLegacyPolicy(policyOrOptions)
      ? { policy: policyOrOptions }
      : (policyOrOptions || {});
    // Historical focused behavior treated malformed/unknown records as stale.
    try {
      return this.passwordService.needsRehash(storedHash, options);
    } catch {
      return true;
    }
  }

  setPepper(secret, id = 'legacy') {
    this.keyring.setPepper(secret, id || 'legacy');
    return this;
  }

  getPepper() { return this.keyring.getPepperCopy(); }
  hasPepper() { return this.keyring.hasPepper(); }
  pepperId() { return this.keyring.primaryId(); }

  setPepperKeyring(keys, options = {}) {
    this.keyring.configure(keys, options);
    return this;
  }

  rotatePepper(entry, options = {}) {
    this.keyring.rotate(entry, options);
    return this;
  }

  setFIPSOnly(value) {
    this._fipsOnly = value === true;
    return this;
  }

  getFIPSOnly() { return this._fipsOnly; }

  sum(data, options = {}) { return this.digestService.sum(data, options); }
  sumStream(readable, options = {}) { return this.digestService.sumStream(readable, options); }
  sumFile(filePath, options = {}) { return this.digestService.sumFile(filePath, options); }
  hmacSign(key, data, options = {}) { return this.macService.sign(key, data, options); }
  hmacVerify(key, data, signature, options = {}) { return this.macService.verify(key, data, signature, options); }
  hmacSignStream(key, readable, options = {}) { return this.macService.signStream(key, readable, options); }

  stableStringify(value, options = {}) {
    return this.canonical.stringify(value, {
      ...options,
      version: options.version || options.canonical || this.options.canonical.defaultVersion,
    });
  }

  ctEqual(left, right) { return constantTimeEqual(left, right); }
  secureCompare(left, right) { return constantTimeEqual(left, right); }
  randomBytesSafe(size) { return randomBytesSafe(size); }

  hooks(handlers, options = {}) {
    this.hookBus.register(handlers, options);
    return this;
  }

  use(plugin, options = {}) {
    this.pluginManager.use(plugin, options);
    return this;
  }

  async useAsync(plugin, options = {}) {
    await this.pluginManager.useAsync(plugin, options);
    return this;
  }

  supportedAlgos() {
    // Exact historical focused return shape.
    return {
      hash: this.digestService.supportedAlgorithms(),
      hmac: ['sha256', 'sha512'],
    };
  }

  supportedAlgorithms() {
    return Object.freeze({
      password: Object.freeze(this.capabilities().algorithms.password.slice()),
      hash: Object.freeze(this.digestService.supportedAlgorithms()),
      hmac: Object.freeze(['sha256', 'sha512']),
    });
  }

  stats() {
    const counters = Object.assign({}, this._legacyMetrics.counters);
    const durations = Object.create(null);
    for (const [key, value] of Object.entries(this._legacyMetrics.durations)) {
      durations[key] = {
        count: value.count,
        sum: value.sum,
        min: value.min,
        max: value.max,
        avg: value.count > 0 ? value.sum / value.count : 0,
      };
    }
    return { counters, durations };
  }

  // Historical private helpers retained for integrations that instrumented them.
  _observe(name, labels = {}, value = 1) {
    const key = legacyLabelKey(String(name), labels);
    this._legacyMetrics.counters[key] = (this._legacyMetrics.counters[key] || 0) + Number(value == null ? 1 : value);
    return this;
  }

  _observeDuration(name, labels = {}, seconds = 0) {
    const key = legacyLabelKey(String(name), labels);
    const numeric = Math.max(0, Number(seconds) || 0);
    const current = this._legacyMetrics.durations[key];
    if (!current) {
      this._legacyMetrics.durations[key] = { count: 1, sum: numeric, min: numeric, max: numeric };
    } else {
      current.count++;
      current.sum += numeric;
      current.min = Math.min(current.min, numeric);
      current.max = Math.max(current.max, numeric);
    }
    return numeric;
  }

  _runHooks(name, payload) {
    return this.hookBus.dispatch(name, payload, this.context());
  }

  _emitError(error, context = {}) {
    this._observe('hash_errors_total', { code: error?.code || error?.name || 'Error' });
    return this.reportError(error, context);
  }

  close() {
    if (!this.ready || this._closing) return;
    this.ready = false;
    this.emit('close');
    this.hookBus.dispatchSync('onClose', { profile: this.profileName }, this.context());
    this.removeAllListeners();
    this.keyring.dispose();
    this._disposePromise = Promise.allSettled([
      this.pluginManager.dispose(),
      this.executor.close({ drain: false }),
    ]).then(() => undefined);
  }

  // -----------------------------------------------------------------------
  // Enterprise fluent and operational API
  // -----------------------------------------------------------------------

  make(password, options = {}) { return this.passwordService.hash(password, options); }
  check(password, storedHash, options = {}) { return this.passwordService.check(password, storedHash, options); }
  verify(password, storedHash, options = {}) { return this.passwordService.verify(password, storedHash, options); }
  verifyAndUpgrade(password, storedHash, options = {}) { return this.passwordService.verifyAndUpgrade(password, storedHash, options); }
  inspect(storedHash, options = {}) { return this.passwordService.inspect(storedHash, options); }
  explainNeedsRehash(storedHash, options = {}) { return this.passwordService.explainNeedsRehash(storedHash, options); }

  signEnvelope(payload, key, options = {}) {
    const issuedAt = options.issuedAt ?? Math.floor(Date.now() / 1000);
    const protectedHeader = {
      v: 1,
      alg: options.algorithm || options.algo || 'sha256',
      enc: options.encoding || options.enc || 'base64url',
      canonical: options.canonical || 'canonical-v2',
      context: options.context || 'rawnode-envelope',
      kid: options.keyId || null,
      iat: issuedAt,
      ...(options.expiresAt != null ? { exp: Number(options.expiresAt) } : {}),
    };
    const body = { protected: protectedHeader, payload };
    const signature = this.macService.sign(key, body, {
      algorithm: protectedHeader.alg,
      encoding: protectedHeader.enc,
      canonical: protectedHeader.canonical,
      context: protectedHeader.context,
    });
    return Object.freeze({ ...body, signature });
  }

  verifyEnvelope(envelope, key, options = {}) {
    if (!envelope || typeof envelope !== 'object' || !envelope.protected || envelope.signature == null) return false;
    const header = envelope.protected;
    const now = options.now ?? Math.floor(Date.now() / 1000);
    if (header.exp != null && now > Number(header.exp) + Number(options.clockTolerance || 0)) return false;
    return this.macService.verify(key, { protected: header, payload: envelope.payload }, envelope.signature, {
      algorithm: header.alg,
      encoding: header.enc,
      canonical: header.canonical,
      context: header.context,
    });
  }

  onHook(name, handler, options = {}) { return this.hookBus.on(name, handler, options); }
  onceHook(name, handler, options = {}) { return this.hookBus.once(name, handler, options); }
  unuse(pluginOrName) { return this.pluginManager.remove(pluginOrName); }
  unuseAsync(pluginOrName) { return this.pluginManager.removeAsync(pluginOrName); }

  profile(name) {
    this.policyRegistry.get(name);
    return new HashScope(this, { profile: name });
  }

  driver(name) {
    this.drivers.get(normalizeAlgorithm(name));
    return new HashScope(this, { algorithm: normalizeAlgorithm(name) });
  }

  forTenant(tenantId) { return new HashScope(this, { tenantId }); }
  with(options = {}) { return new HashScope(this, options); }

  registerProfile(name, definition, options = {}) {
    this.policyRegistry.register(name, definition, options);
    return this;
  }

  setProfile(name, overrides = undefined) {
    const policy = this.policyRegistry.get(name);
    this.profileName = String(name);
    this.effectivePolicy = overrides ? policy.with(overrides, { production: this.options.production === true }) : policy;
    this.policy = createLegacyPolicy(this.effectivePolicy);
    if (!overrides?.canonicalVersion && !overrides?.canonical?.defaultVersion) {
      this.canonical.defaultVersion = compatibilityCanonical(this.profileName);
      this.options.canonical.defaultVersion = this.canonical.defaultVersion;
    }
    return this;
  }

  passwordBuilder(options = {}) { return new PasswordBuilder(this.passwordService, options); }
  digest(source, options = {}) { return new DigestBuilder(this.digestService, source, options); }
  digestBuilder(source, options = {}) { return this.digest(source, options); }
  mac(key, data, options = {}) { return new MacBuilder(this.macService, key, data, options); }
  macBuilder(key, data, options = {}) { return this.mac(key, data, options); }

  capabilities() {
    const kdf = this.executor.capabilities();
    return Object.freeze({
      ...kdf,
      algorithms: Object.freeze({
        password: Object.freeze(this.drivers.names().filter((name) => name !== 'argon2id' || kdf.argon2id)),
        hash: Object.freeze(this.digestService.supportedAlgorithms()),
        hmac: Object.freeze(['sha256', 'sha512']),
        formats: Object.freeze([
          'phc:scrypt',
          'phc:pbkdf2-sha256',
          ...(kdf.argon2id ? ['phc:argon2id'] : []),
          'legacy-pbkdf2-v1',
          'legacy-scrypt-v1',
          'auth-scrypt-v1',
        ]),
      }),
      profiles: Object.freeze(this.policyRegistry.names()),
      runtime: Object.freeze({ node: process.version, openssl: process.versions.openssl }),
    });
  }

  enterpriseStats() {
    return Object.freeze({
      metrics: this.metrics.snapshot(),
      scheduler: this.scheduler.snapshot(),
      workers: this.workerPool.snapshot(),
      keyring: this.keyring.status(),
      plugins: this.pluginManager.snapshot(),
      hooks: this.hookBus.snapshot(),
      profile: this.profileName,
      policy: cloneValue(this.resolvePolicy().toJSON()),
    });
  }

  prometheus() { return this.metrics.toPrometheus(); }
  health() { return this.healthService.snapshot(); }
  healthSnapshot() { return this.healthService.snapshot(); }

  async doctor(options = {}) {
    return this.diagnostics.doctor(options);
  }

  async dispose(options = {}) {
    if (this._disposePromise) return this._disposePromise;
    if (this._closing) return;
    this._closing = true;
    const wasReady = this.ready;
    this.ready = false;
    if (wasReady) {
      this.emit('close');
      await this.hookBus.dispatch('onClose', { profile: this.profileName }, this.context());
    }
    this.removeAllListeners();
    this.keyring.dispose();
    this._disposePromise = Promise.allSettled([
      this.pluginManager.dispose(),
      this.executor.close({ drain: options.drain !== false, timeoutMs: options.timeoutMs }),
    ]).then(() => undefined);
    await this._disposePromise;
    this._closing = false;
  }

  async [Symbol.asyncDispose]() { await this.dispose(); }
}

function normalizeOptions(options = {}) {
  const copy = deepMerge(options);
  if (copy.canonicalVersion) copy.canonical = deepMerge(copy.canonical || {}, { defaultVersion: copy.canonicalVersion });
  if (copy.execution?.scheduler?.maxQueueBytes != null && copy.execution.scheduler.maxQueuedBytes == null) {
    copy.execution.scheduler.maxQueuedBytes = copy.execution.scheduler.maxQueueBytes;
  }
  if (copy.execution?.scheduler?.perTenantConcurrency != null && copy.execution.scheduler.maxActivePerTenant == null) {
    copy.execution.scheduler.maxActivePerTenant = copy.execution.scheduler.perTenantConcurrency;
  }
  return copy;
}

function createLegacyPolicy(profile, overrides = {}) {
  return {
    default: normalizeAlgorithm(overrides.default || overrides.algorithm || profile.algorithm),
    scrypt: { ...profile.scrypt, ...(overrides.scrypt || {}) },
    pbkdf2: { ...profile.pbkdf2, ...(overrides.pbkdf2 || {}) },
    argon2id: { ...profile.argon2id, ...(overrides.argon2id || overrides.argon2 || {}) },
  };
}

function normalizePolicyOverrides(input = {}) {
  if (!input || typeof input !== 'object') return {};
  const output = deepMerge(input);
  if (output.default != null && output.algorithm == null) output.algorithm = normalizeAlgorithm(output.default);
  if (output.algo != null && output.algorithm == null) output.algorithm = normalizeAlgorithm(output.algo);
  if (output.argon2 && !output.argon2id) output.argon2id = output.argon2;
  delete output.default;
  delete output.algo;
  return output;
}

function normalizeAlgorithm(value) {
  const name = String(value || 'scrypt').toLowerCase();
  if (name === 'pbkdf2-sha256') return 'pbkdf2';
  if (name === 'argon2') return 'argon2id';
  return name;
}

function compatibilityCanonical(profile) {
  if (profile === 'core-v1') return 'core-v1';
  if (profile === 'app-v1') return 'app-v1';
  if (profile === 'focused-v1') return 'focused-v1';
  return 'canonical-v2';
}

function looksLikeLegacyPolicy(value) {
  return Boolean(value && typeof value === 'object' && (
    value.default != null || value.scrypt != null || value.pbkdf2 != null || value.argon2id != null
  ) && value.profile == null && value.signal == null && value.tenantId == null);
}

function legacyLabelKey(name, labels) {
  if (!labels || Object.keys(labels).length === 0) return name;
  const keys = Object.keys(labels).sort();
  return `${name}{${keys.map((key) => `${key}=${String(labels[key])}`).join(',')}}`;
}

export default HashManager;
