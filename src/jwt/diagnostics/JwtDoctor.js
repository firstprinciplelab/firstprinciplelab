'use strict';

import { getFips } from 'node:crypto';
import { classifyKey } from '../security/KeyClassifier.js';
import { resolveCompatibilityProfile } from '../compatibility/CompatibilityProfile.js';
import { listAlgorithms } from '../algs/index.js';

const SEVERITY_WEIGHT = Object.freeze({ critical: 25, warning: 8, info: 0 });
const ASYMMETRIC = new Set(['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512', 'Ed25519', 'Ed448', 'EdDSA']);
const SYMMETRIC = new Set(['HS256', 'HS384', 'HS512']);

function own(value, key) { return value != null && Object.prototype.hasOwnProperty.call(value, key); }
function get(config, path, fallback) {
  if (config == null) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(path);
      return value === undefined ? fallback : value;
    } catch {}
  }
  let current = config;
  for (const part of String(path).split('.')) {
    if (!current || typeof current !== 'object' || !own(current, part)) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}
function array(value) { return value == null ? [] : Array.isArray(value) ? value : String(value).split(',').map((entry) => entry.trim()).filter(Boolean); }
function durationSeconds(value) {
  if (Number.isFinite(value)) return Number(value);
  const match = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?\s*$/i.exec(String(value || ''));
  if (!match) return null;
  const factors = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
  return Number(match[1]) * factors[(match[2] || 's').toLowerCase()];
}

export class JwtDoctor {
  constructor(options = {}) {
    this.runtime = options.runtime || null;
    this.config = options.config || {};
    this.environment = options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development';
    this.findings = [];
  }

  add(severity, code, message, recommendation, details) {
    this.findings.push({ severity, code, message, recommendation, ...(details ? { details } : {}) });
  }

  run() {
    this.findings = [];
    const runtime = this.runtime;
    const configuredProfile = runtime?.compatibility?.name || get(this.config, 'profile', 'v1');
    const profile = resolveCompatibilityProfile(configuredProfile);
    const signAlgorithms = array(get(this.config, 'sign.algorithms', get(this.config, 'algorithms', [])));
    const verifyAlgorithms = array(get(this.config, 'verify.algorithms', get(this.config, 'algorithms', [])));
    const algorithms = Array.from(new Set([...signAlgorithms, ...verifyAlgorithms]));
    const signingKey = runtime?.signKey ?? get(this.config, 'signingKey', get(this.config, 'secret'));
    const verificationKey = runtime?.verifyKey ?? get(this.config, 'verificationKey', signingKey);

    if (this.environment === 'production' && !['production', 'fips'].includes(profile.name)) {
      this.add('critical', 'legacy_profile_in_production', `JWT profile '${profile.name}' is active in production.`, 'Set JWT_PROFILE=production after running the compatibility suite.');
    }
    if (!algorithms.length && !runtime?.keyRing) {
      this.add('critical', 'algorithms_not_explicit', 'No explicit JWT algorithm allow-list is configured.', 'Configure sign.algorithms and verify.algorithms, or bind every key to exactly one algorithm.');
    }
    const hasSymmetric = algorithms.some((alg) => SYMMETRIC.has(alg));
    const hasAsymmetric = algorithms.some((alg) => ASYMMETRIC.has(alg));
    if (hasSymmetric && hasAsymmetric && !runtime?.keyRing) {
      this.add('warning', 'mixed_algorithm_families', 'Symmetric and asymmetric algorithms share one unconstrained verifier.', 'Use separate token policies/key rings for HMAC and public-key tokens.');
    }

    this._checkKey('signing', signingKey, signAlgorithms, profile);
    if (verificationKey !== signingKey) this._checkKey('verification', verificationKey, verifyAlgorithms, profile);

    const issuer = get(this.config, 'verify.issuer', get(this.config, 'issuer'));
    const audience = get(this.config, 'verify.audience', get(this.config, 'audience'));
    if (this.environment === 'production' && !issuer) this.add('warning', 'issuer_not_required', 'Production verification does not require an issuer.', 'Configure JWT_ISSUER or a token-policy-specific issuer.');
    if (this.environment === 'production' && !audience) this.add('warning', 'audience_not_required', 'Production verification does not require an audience.', 'Configure JWT_AUDIENCE or a token-policy-specific audience.');

    const jwksUri = get(this.config, 'jwks.uri', get(this.config, 'jwks.jwksUri'));
    if (jwksUri && String(jwksUri).startsWith('http://')) this.add('critical', 'insecure_jwks_uri', 'Remote JWKS uses cleartext HTTP.', 'Use HTTPS and keep private-network/redirect protections enabled.');
    if (jwksUri && get(this.config, 'jwks.allowPrivateNetwork', false) === true) this.add('warning', 'jwks_private_network_allowed', 'Remote JWKS may connect to private network addresses.', 'Disable allowPrivateNetwork unless this is an intentional internal deployment.');

    const revocationEnabled = get(this.config, 'revocation.enabled', !!runtime?.revocation);
    const failClosed = runtime?.revocation?.failClosed ?? get(this.config, 'revocation.failClosed', profile.failClosedRevocation);
    if (revocationEnabled && this.environment === 'production' && !failClosed) this.add('critical', 'revocation_fail_open', 'Revocation is enabled but backend errors fail open.', 'Set revocation.failClosed=true for protected production routes.');

    const cookieName = get(this.config, 'middleware.cookieName');
    const csrfRequired = get(this.config, 'middleware.csrfRequired', false);
    if (cookieName && this.environment === 'production' && !csrfRequired) this.add('critical', 'cookie_without_csrf', 'JWT cookie authentication is enabled without mandatory CSRF validation.', 'Enable middleware.csrfRequired or use Authorization headers only.');

    const accessLifetime = durationSeconds(get(this.config, 'policies.access.maxLifetime', get(this.config, 'sign.expiresIn')));
    if (accessLifetime && accessLifetime > 3600) this.add('warning', 'long_lived_access_token', `Access-token lifetime is ${Math.round(accessLifetime)} seconds.`, 'Keep access tokens at or below one hour and use rotating refresh tokens.');

    const runtimeHealth = runtime?.health?.() || null;
    if (runtimeHealth?.ready === false) this.add('critical', 'runtime_not_ready', 'JWT runtime is not ready.', 'Inspect key-ring, JWKS, and revocation health before accepting traffic.', runtimeHealth);
    const ring = runtime?.keyRing?.snapshot?.();
    if (ring?.entries?.some((entry) => entry.status === 'compromised')) this.add('critical', 'compromised_key_present', 'The key ring contains a compromised key.', 'Revoke tokens signed by the key and remove it after the verification grace policy.');
    if (ring && !ring.entries.some((entry) => entry.status === 'primary')) this.add('critical', 'missing_primary_key', 'The key ring has no primary signing key.', 'Promote or rotate a key to primary before serving signing traffic.');

    if (profile.name === 'fips' && getFips() !== 1) this.add('critical', 'fips_runtime_disabled', 'The FIPS JWT profile is selected but Node.js FIPS mode is not active.', 'Run a FIPS-capable Node.js build with FIPS mode enabled.');
    const supportedAlgorithms = new Set(listAlgorithms().map((entry) => entry.name));
    if (algorithms.some((alg) => !supportedAlgorithms.has(alg))) this.add('critical', 'unsupported_algorithm', 'Configuration contains an unsupported algorithm.', 'Use jwt.listAlgorithms() to select implemented algorithms.');

    const critical = this.findings.filter((finding) => finding.severity === 'critical').length;
    const warning = this.findings.filter((finding) => finding.severity === 'warning').length;
    const score = Math.max(0, 100 - this.findings.reduce((total, finding) => total + (SEVERITY_WEIGHT[finding.severity] || 0), 0));
    return {
      ok: critical === 0,
      score,
      environment: this.environment,
      profile: profile.name,
      fips: getFips() === 1,
      algorithms,
      health: runtimeHealth,
      summary: { critical, warning, info: this.findings.length - critical - warning },
      findings: this.findings.map((finding) => ({ ...finding })),
    };
  }

  _checkKey(label, key, algorithms, profile) {
    if (!key) {
      this.add('critical', `${label}_key_missing`, `No ${label} key is configured.`, `Configure a ${label} key, key ring, external signer, or JWKS resolver.`);
      return;
    }
    if (key && typeof key === 'object' && (typeof key.getKey === 'function' || typeof key.selectForSign === 'function')) return;
    const info = classifyKey(key);
    if (info.kind === 'unknown') {
      this.add('critical', `${label}_key_unknown`, `The ${label} key representation is not recognized.`, 'Use Buffer, string, KeyObject, CryptoKey, JWK, PEM, certificate, KeyRing, or resolver.');
      return;
    }
    if (info.family === 'hmac') {
      const minimum = Math.max(32, profile.minimumHmacBytes || 0);
      if (Number.isFinite(info.bytes) && info.bytes < minimum) this.add('critical', `${label}_hmac_weak`, `${label[0].toUpperCase() + label.slice(1)} HMAC key is ${info.bytes} bytes.`, `Use at least ${minimum} random bytes.`);
      if (typeof key === 'string' && /default|changeme|password|secret/i.test(key)) this.add('critical', `${label}_hmac_predictable`, `${label[0].toUpperCase() + label.slice(1)} HMAC key appears predictable.`, 'Generate the key with cryptographically secure random bytes.');
    }
    if (info.family === 'rsa' && Number.isFinite(info.bits) && info.bits < 2048) this.add('critical', `${label}_rsa_weak`, `${label[0].toUpperCase() + label.slice(1)} RSA key is ${info.bits} bits.`, 'Use RSA keys of at least 2048 bits.');
    if (algorithms.length && info.family === 'hmac' && algorithms.some((alg) => ASYMMETRIC.has(alg))) this.add('warning', `${label}_algorithm_mismatch`, `${label[0].toUpperCase() + label.slice(1)} key is symmetric while asymmetric algorithms are enabled.`, 'Bind algorithms to matching keys through KeyRing entries.');
  }
}

export function diagnoseJwt(options = {}) { return new JwtDoctor(options).run(); }
export default JwtDoctor;
