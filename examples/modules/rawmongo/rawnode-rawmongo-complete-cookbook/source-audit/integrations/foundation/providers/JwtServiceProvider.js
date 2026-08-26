'use strict';

import jwt, {
  JwtRuntime,
  KeyRing,
  RevocationManager,
  JwtMetrics,
  JwtAudit,
  createJWKSKeyStore,
  createMultiTenantKeyStore,
  setKeyCacheSize,
} from '#jwt';
import defaultJwtConfig from '../../../config/jwt.js';
import { JWT_COMMANDS } from '../../jwt/console/commands.js';
import { JwtDoctor } from '../../jwt/diagnostics/JwtDoctor.js';
import { JWTConfigurationError } from '../../jwt/utils/errors.js';

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function merge(base, extension) {
  const output = { ...(base || {}) };
  for (const [key, value] of Object.entries(extension || {})) {
    output[key] = isObject(value) && isObject(output[key]) ? merge(output[key], value) : value;
  }
  return output;
}
function resolve(app, key, fallback = null) {
  try { return app?.resolve?.(key) ?? fallback; } catch { return fallback; }
}
function configGet(config, key, fallback = undefined) {
  try {
    if (typeof config?.get === 'function') {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  let current = config;
  for (const part of String(key).split('.')) {
    if (!isObject(current) || !Object.prototype.hasOwnProperty.call(current, part)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}
function bind(app, kind, key, factory) {
  if (typeof app?.[kind] === 'function') return app[kind](key, factory);
  if (typeof app?.container?.[kind] === 'function') return app.container[kind](key, factory);
  if (typeof app?.bind === 'function') return app.bind(key, factory);
  throw new JWTConfigurationError(`Application container cannot bind '${key}'`);
}
function bindValue(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.container?.instance === 'function') return app.container.instance(key, value);
  return bind(app, 'singleton', key, () => value);
}
function tag(app, keys, name) {
  try {
    if (typeof app?.tag === 'function') return app.tag(keys, name);
    if (typeof app?.container?.tag === 'function') return app.container.tag(keys, name);
  } catch {}
}
function logger(app) { return resolve(app, 'logger', console); }

export class JwtServiceProvider {
  static dependencies = ['app'];
  static priority = 5;

  constructor(app) {
    this.app = app;
    this.runtime = null;
    this.resources = [];
    this.configuration = null;
  }

  register() {
    const repository = resolve(this.app, 'config', null);
    const supplied = configGet(repository, 'jwt', {});
    this.configuration = Object.freeze(merge(defaultJwtConfig, supplied));
    setKeyCacheSize(this.configuration.keyCache?.maxItems || 200);

    bindValue(this.app, 'jwt.config', this.configuration);
    bind(this.app, 'singleton', 'jwt.metrics', () => new JwtMetrics(this.configuration.metrics || {}));
    bind(this.app, 'singleton', 'jwt.audit', () => new JwtAudit({
      ...(this.configuration.audit || {}),
      events: resolve(this.app, 'events'),
      logger: resolve(this.app, 'logger'),
    }));

    bind(this.app, 'singleton', 'jwt.keyring', () => this._buildKeyRing());
    bind(this.app, 'singleton', 'jwt.revocation', () => this._buildRevocation());
    bind(this.app, 'singleton', 'jwt.runtime', () => this._buildRuntime());
    bind(this.app, 'singleton', 'jwt', () => jwt);
    bind(this.app, 'singleton', 'jwt.library', () => jwt);

    // Compatibility service: current controllers keep working. Verification
    // returns null on failure, while verifyOrThrow exposes enterprise semantics.
    bind(this.app, 'singleton', 'jwt.signer', () => {
      const runtime = resolve(this.app, 'jwt.runtime');
      return Object.freeze({
        sign: (payload, options = {}) => runtime.sign(payload, options),
        verify: async (token, options = {}) => {
          try { return await runtime.verify(token, options); } catch { return null; }
        },
        verifyOrThrow: (token, options = {}) => runtime.verify(token, options),
        verifySafe: (token, options = {}) => runtime.verifySafe(token, options),
        token: (payload = {}, options = {}) => runtime.token(payload, options),
      });
    });
    bind(this.app, 'singleton', 'jwt.verifier', () => {
      const runtime = resolve(this.app, 'jwt.runtime');
      const verifier = (token, options = {}) => runtime.verify(token, options);
      verifier.safe = (token, options = {}) => runtime.verifySafe(token, options);
      verifier.builder = (token, options = {}) => runtime.verifier(token, options);
      return verifier;
    });
    bind(this.app, 'singleton', 'jwt.middleware', () => (options = {}) => resolve(this.app, 'jwt.runtime').authenticate({ ...(this.configuration.middleware || {}), ...options }));
    bind(this.app, 'singleton', 'jwt.doctor', () => new JwtDoctor({ runtime: resolve(this.app, 'jwt.runtime'), config: this.configuration }));

    const commandKeys = [];
    for (const Command of JWT_COMMANDS) {
      const probe = new Command(this.app);
      const name = String(probe.signature).trim().split(/\s+/)[0];
      const key = `console.command.${name}`;
      bind(this.app, 'singleton', key, () => new Command(this.app));
      commandKeys.push(key);
    }
    tag(this.app, commandKeys, 'console.command');
  }

  async boot() {
    const runtime = resolve(this.app, 'jwt.runtime');
    const cfg = this.configuration;
    if (cfg.jwks?.backgroundRefresh) {
      for (const resource of this.resources) resource.startBackgroundRefresh?.();
    }
    if (cfg.startup?.warmup) {
      try { await runtime.warmup({ failFast: cfg.startup?.failFast === true }); }
      catch (error) {
        logger(this.app)?.error?.('[JWT] warmup failed', { code: error?.code, message: error?.message });
        if (cfg.startup?.failFast) throw error;
      }
    }
    const report = resolve(this.app, 'jwt.doctor').run();
    if (!report.ok) logger(this.app)?.warn?.('[JWT] doctor found critical issues', { summary: report.summary, score: report.score });
    if (!report.ok && cfg.startup?.failOnDoctorCritical) throw new JWTConfigurationError('JWT doctor found critical startup issues', { details: report.summary });
  }

  async tearDown() { await this._close(); }
  async terminate() { await this._close(); }
  async shutdown() { await this._close(); }

  _buildKeyRing() {
    const external = resolve(this.app, 'jwt.keys', null);
    const entries = external || this.configuration.keys;
    return entries ? new KeyRing(entries, { name: this.configuration.keyRingName, events: resolve(this.app, 'events') }) : null;
  }

  _buildRevocation() {
    if (!this.configuration.revocation?.enabled) return null;
    const cache = resolve(this.app, this.configuration.revocation.cacheBinding || 'cache');
    if (!cache) {
      if (this.configuration.startup?.failFast) throw new JWTConfigurationError('JWT revocation is enabled but the cache binding is unavailable');
      return null;
    }
    return new RevocationManager({
      ...this.configuration.revocation,
      cache,
      redis: resolve(this.app, 'redis'),
      events: resolve(this.app, 'events'),
      application: process.env.APP_NAME || 'rawnode',
      environment: this.configuration.environment,
    });
  }

  _buildRuntime() {
    if (this.runtime) return this.runtime;
    const cfg = this.configuration;
    const keyRing = resolve(this.app, 'jwt.keyring');
    const metrics = resolve(this.app, 'jwt.metrics');
    const audit = resolve(this.app, 'jwt.audit');
    const revocation = resolve(this.app, 'jwt.revocation');
    const externalSigningKey = resolve(this.app, 'jwt.signingKey', null);
    const externalVerificationKey = resolve(this.app, 'jwt.verificationKey', null);
    const externalSigner = resolve(this.app, 'jwt.externalSigner', null);
    let signKey = keyRing || externalSigningKey || cfg.signingKey || cfg.secret;
    let verifyKey = keyRing || externalVerificationKey || cfg.verificationKey || cfg.secret;

    if (cfg.jwks?.enabled && cfg.jwks?.uri) {
      const cache = resolve(this.app, cfg.jwks.cacheBinding || 'cache');
      const store = createJWKSKeyStore({
        ...cfg.jwks,
        jwksUri: cfg.jwks.uri,
        cache,
        allowPrivateNetworks: cfg.jwks.allowPrivateNetwork === true,
        maxRefreshesPerMinute: cfg.jwks.maxRefreshesPerWindow || cfg.jwks.maxRefreshesPerMinute,
        events: resolve(this.app, 'events'),
      });
      this.resources.push(store);
      verifyKey = store;
    }

    if (cfg.tenancy?.enabled) {
      const tenants = resolve(this.app, cfg.tenancy.tenantsBinding || 'jwt.tenants', null);
      if (!tenants) throw new JWTConfigurationError('JWT tenancy is enabled but no tenant allow-list is bound');
      const tenantStore = createMultiTenantKeyStore({
        tenants,
        defaultTenant: cfg.tenancy.defaultTenant,
        maxTenantIdBytes: cfg.tenancy.maxTenantIdBytes,
        resolveTenant: resolve(this.app, 'jwt.tenantResolver', undefined),
      });
      this.resources.push(tenantStore);
      verifyKey = tenantStore;
    }

    if (!signKey && externalSigner) signKey = { material: null, signer: externalSigner, id: 'external', kid: cfg.sign?.kid, algorithms: cfg.sign?.algorithms };
    const sign = { ...(cfg.sign || {}) };
    if (externalSigner) sign.externalSigner = externalSigner;
    this.runtime = new JwtRuntime({
      compatibility: cfg.profile,
      keyRing,
      signKey,
      verifyKey,
      sign,
      verify: cfg.verify || {},
      defaults: { limits: cfg.limits || {} },
      policies: cfg.policies || {},
      revocation,
      metrics,
      audit,
      events: resolve(this.app, 'events'),
      logger: resolve(this.app, 'logger'),
    });
    for (const resource of this.resources) this.runtime.registerResource(resource);
    return this.runtime;
  }

  async _close() {
    const runtime = this.runtime || resolve(this.app, 'jwt.runtime', null);
    try { await runtime?.close?.(); } finally { this.runtime = null; }
  }
}

export default JwtServiceProvider;
