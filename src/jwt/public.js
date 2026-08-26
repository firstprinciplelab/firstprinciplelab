'use strict';

import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { sign } from './signer.js';
import { verify, verifySafe } from './verifier.js';
import { decodeJSON, decode as decodePartBuffer, tryDecodeJSON } from './utils/base64.js';
import { splitCompactToken, parseProtectedHeader, parsePayload, parseSignature } from './security/TokenParser.js';
import { inspectToken } from './utils/inspect.js';
import * as errors from './utils/errors.js';
import { authenticate, extractJwtCredential } from './middleware/auth.js';
import { createJWKSKeyStore, createJWKSKeyResolver, JwksKeyStore } from './keys/JwksKeyStore.js';
import { createMultiTenantKeyStore, MultiTenantKeyStore } from './keys/MultiTenantKeyStore.js';
import { KeyRing } from './keys/KeyRing.js';
import { jwkThumbprint, exportPublicJwk, jwksEtag } from './keys/JwkThumbprint.js';
import { RevocationManager } from './revocation/RevocationManager.js';
import { JwtRuntime, createJwtRuntime } from './runtime/JwtRuntime.js';
import { TokenPolicy, TokenPolicyRegistry, createTokenPolicy, defaultTokenPolicyRegistry } from './policy/TokenPolicy.js';
import { JwtMetrics } from './observability/JwtMetrics.js';
import { JwtAudit } from './observability/JwtAudit.js';
import { JwtContext } from './observability/JwtContext.js';
import { JwtDoctor, diagnoseJwt } from './diagnostics/JwtDoctor.js';
import { JWT_COMMANDS } from './console/commands.js';
import { classifyKey, assertKeyCompatible, isAsymmetricKey, isSymmetricKey } from './security/KeyClassifier.js';
import { clearKeyCache, setKeyCacheSize, getKeyCacheMetrics } from './utils/key-cache.js';
import { ALGORITHMS, listAlgorithms, registerAlgorithm, unregisterAlgorithm } from './algs/index.js';
import { jwe, encrypt, decryptJwe, signThenEncrypt, decryptThenVerify } from './jwe/index.js';
import { dpop, createDPoPProof, verifyDPoPProof } from './oauth/dpop.js';
import { oauthProfiles, installOAuthProfiles } from './oauth/profiles.js';
import { confirmationClaim, assertConfirmationBinding, certificateThumbprint, accessTokenHash } from './oauth/confirmation.js';
import { COMPATIBILITY_PROFILES, resolveCompatibilityProfile } from './compatibility/CompatibilityProfile.js';

export function decodeToken(input, options = {}) {
  if (typeof input !== 'string') throw new errors.InvalidTokenError('Token must be a string');
  const first = input.indexOf('.');
  if (first === -1) return decodeJSON(input, {
    strict: options.strict === true,
    strictUtf8: options.strictUtf8 === true,
  });
  const parts = splitCompactToken(input, options);
  const header = parseProtectedHeader(parts.rawHeader, options);
  const payload = parsePayload(parts.rawPayload, options);
  if (options.complete) return { header, payload, signature: parseSignature(parts.rawSignature, options) };
  return payload;
}

export const decodeUnverified = decodeToken;


export function createSigner(defaultKey, defaults = {}) {
  const compiled = (payload, options = {}) => sign(payload, defaultKey, { ...defaults, ...options });
  compiled.token = (payload = {}, options = {}) => createJwtRuntime({ signKey: defaultKey, sign: defaults }).token(payload, options);
  return compiled;
}

export function createVerifier(defaultKeyOrResolver, defaults = {}) {
  const compiled = (token, options = {}) => verify(token, defaultKeyOrResolver, { ...defaults, ...options });
  compiled.safe = (token, options = {}) => verifySafe(token, defaultKeyOrResolver, { ...defaults, ...options });
  compiled.builder = (token, options = {}) => createJwtRuntime({ verifyKey: defaultKeyOrResolver, verify: defaults }).verifier(token, options);
  return compiled;
}

export async function revoke(tokenOrJti, cache, options = {}) {
  if (!cache || typeof cache.set !== 'function') throw new errors.JWTError('revoke() requires a cache with .set()', { code: 'cache_required' });
  if (options.namespace || options.namespaced) {
    const manager = new RevocationManager({
      cache,
      prefix: options.prefix || 'rawnode:jwt:revocation:',
      environment: options.environment,
      application: options.application,
      writeLegacy: options.writeLegacy === true,
      legacyPrefix: options.legacyPrefix || 'blacklist:',
    });
    return await manager.revoke(tokenOrJti, { ...options, decode: decodeToken });
  }

  const prefix = options.prefix || 'blacklist:';
  let jti = tokenOrJti;
  let ttl = options.ttl;
  if (typeof tokenOrJti === 'string' && tokenOrJti.includes('.')) {
    const decoded = decodeToken(tokenOrJti, { complete: false });
    if (decoded?.jti) jti = decoded.jti;
    if (ttl === undefined && typeof decoded?.exp === 'number') {
      const now = Number.isFinite(options.now) ? options.now : Math.floor(Date.now() / 1000);
      ttl = Math.max(0, decoded.exp - now);
    }
  }
  if (typeof jti !== 'string' || !jti) throw new errors.JWTError('revoke() requires a jti or a token with a jti', { code: 'missing_jti', status: 400 });
  if (Number.isFinite(ttl) && ttl <= 0) return false;
  await cache.set(`${prefix}${jti}`, true, ttl);
  return true;
}

export async function isRevoked(tokenOrJti, cache, options = {}) {
  if (!cache || typeof cache.get !== 'function') return false;
  if (options.namespace || options.namespaced) {
    const complete = typeof tokenOrJti === 'string' && tokenOrJti.includes('.') ? decodeToken(tokenOrJti, { complete: true }) : { payload: { jti: tokenOrJti }, header: {} };
    const manager = new RevocationManager({ cache, prefix: options.prefix, environment: options.environment, application: options.application, checkLegacy: options.checkLegacy, legacyPrefix: options.legacyPrefix });
    try { await manager.check(complete.payload, complete.header, { token: typeof tokenOrJti === 'string' && tokenOrJti.includes('.') ? tokenOrJti : undefined, tenant: options.tenant }); return false; }
    catch (error) { if (error instanceof errors.TokenRevokedError) return true; throw error; }
  }
  const prefix = options.prefix || 'blacklist:';
  let jti = tokenOrJti;
  if (typeof tokenOrJti === 'string' && tokenOrJti.includes('.')) jti = decodeToken(tokenOrJti)?.jti;
  if (!jti) return false;
  const value = await cache.get(`${prefix}${jti}`);
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function tokenFingerprint(token) {
  return createHash('sha256').update(String(token)).digest('base64url');
}

installOAuthProfiles(defaultTokenPolicyRegistry);

const facade = {
  sign,
  verify,
  verifySafe,
  decode: decodeToken,
  decodeUnverified,
  inspect: inspectToken,
  decodeJSON,
  decodePart: decodeJSON,
  revoke,
  isRevoked,
  authenticate,
  extractJwtCredential,
  createSigner,
  createVerifier,
  createRuntime: createJwtRuntime,
  createJwtRuntime,
  createJWKSKeyStore,
  createJWKSKeyResolver,
  createMultiTenantKeyStore,
  KeyRing,
  RevocationManager,
  TokenPolicy,
  TokenPolicyRegistry,
  createTokenPolicy,
  JwtRuntime,
  JwtMetrics,
  JwtAudit,
  JwtContext,
  JwtDoctor,
  diagnose: diagnoseJwt,
  commands: JWT_COMMANDS,
  jwe,
  encrypt,
  decrypt: decryptJwe,
  dpop,
  confirmation: Object.freeze({ confirmationClaim, assertConfirmationBinding, certificateThumbprint, accessTokenHash }),
  classifyKey,
  assertKeyCompatible,
  jwkThumbprint,
  exportPublicJwk,
  tokenFingerprint,
  errors,
  algorithms: ALGORITHMS,
  listAlgorithms,
  profiles: COMPATIBILITY_PROFILES,
};

export default facade;

export {
  sign,
  verify,
  verifySafe,
  decodeToken as decode,
  inspectToken,
  decodeJSON,
  decodePartBuffer,
  authenticate,
  extractJwtCredential,
  createJWKSKeyStore,
  createJWKSKeyResolver,
  JwksKeyStore,
  createMultiTenantKeyStore,
  MultiTenantKeyStore,
  KeyRing,
  jwkThumbprint,
  exportPublicJwk,
  jwksEtag,
  RevocationManager,
  JwtRuntime,
  createJwtRuntime,
  TokenPolicy,
  TokenPolicyRegistry,
  createTokenPolicy,
  defaultTokenPolicyRegistry,
  JwtMetrics,
  JwtAudit,
  JwtContext,
  JwtDoctor,
  diagnoseJwt,
  JWT_COMMANDS,
  classifyKey,
  assertKeyCompatible,
  isAsymmetricKey,
  isSymmetricKey,
  clearKeyCache,
  setKeyCacheSize,
  getKeyCacheMetrics,
  ALGORITHMS,
  listAlgorithms,
  registerAlgorithm,
  unregisterAlgorithm,
  jwe,
  encrypt,
  decryptJwe,
  signThenEncrypt,
  decryptThenVerify,
  dpop,
  createDPoPProof,
  verifyDPoPProof,
  confirmationClaim,
  assertConfirmationBinding,
  certificateThumbprint,
  accessTokenHash,
  oauthProfiles,
  installOAuthProfiles,
  COMPATIBILITY_PROFILES,
  resolveCompatibilityProfile,
  errors,
};
