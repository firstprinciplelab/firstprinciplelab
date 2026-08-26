'use strict';

import { Buffer } from 'node:buffer';
import { getImplementation, getAlgConfig, isSupportedAlgorithm } from './algs/index.js';
import { getKey, assertKeyCompatible, classifyKey } from './utils/key-cache.js';
import { isJwk } from './security/KeyClassifier.js';
import { splitCompactToken, parseProtectedHeader, parsePayload, parseSignature } from './security/TokenParser.js';
import { validateClaims } from './security/ClaimValidator.js';
import { resolveProfileFromOptions } from './compatibility/CompatibilityProfile.js';
import { resolveOperationTokenPolicy } from './policy/resolve.js';
import { RevocationManager } from './revocation/RevocationManager.js';
import { createDeadline, raceWithSignal, throwIfAborted } from './utils/abort.js';
import {
  JWTError,
  JWTConfigurationError,
  InvalidTokenError,
  InvalidHeaderError,
  InvalidSignatureError,
  InvalidAlgorithmError,
  InvalidKeyError,
  KeyNotFoundError,
  TokenRevokedError,
  RevocationBackendError,
} from './utils/errors.js';

function buildSigningInput(rawHeader, rawPayload) {
  const headerLength = Buffer.byteLength(rawHeader);
  const payloadLength = Buffer.byteLength(rawPayload);
  const output = Buffer.allocUnsafe(headerLength + 1 + payloadLength);
  output.write(rawHeader, 0, headerLength, 'utf8');
  output[headerLength] = 46;
  output.write(rawPayload, headerLength + 1, payloadLength, 'utf8');
  return output;
}

function own(object, key) { return object != null && Object.prototype.hasOwnProperty.call(object, key); }

async function resolveVerificationKey(keyOrResolver, header, token, options, signal) {
  const context = { header, token, usage: 'verify', signal };
  const resolver = options.keyResolver;
  let result;
  if (typeof resolver === 'function') {
    result = await raceWithSignal(resolver(header, token, context), signal, 'jwt.verify.keyResolver');
  } else if (typeof keyOrResolver === 'function') {
    result = await raceWithSignal(keyOrResolver(header, token, context), signal, 'jwt.verify.keyResolver');
  } else if (keyOrResolver && typeof keyOrResolver === 'object' && typeof keyOrResolver.getKey === 'function') {
    result = await raceWithSignal(keyOrResolver.getKey(header.kid, header, token, context), signal, 'jwt.verify.keyStore');
  } else if (keyOrResolver instanceof Map && typeof header.kid === 'string') {
    result = keyOrResolver.get(header.kid);
  } else if (keyOrResolver && typeof keyOrResolver === 'object' && !isJwk(keyOrResolver) && typeof header.kid === 'string') {
    const keyInfo = classifyKey(keyOrResolver);
    const isStaticKey = keyInfo.kind !== 'unknown';
    const isStaticKeyWrapper = own(keyOrResolver, 'key') || own(keyOrResolver, 'passphrase') || own(keyOrResolver, 'format');
    result = isStaticKey || isStaticKeyWrapper
      ? keyOrResolver
      : (own(keyOrResolver, header.kid) ? keyOrResolver[header.kid] : undefined);
  } else {
    result = keyOrResolver;
  }

  if (result && typeof result === 'object' && own(result, 'material')) {
    return {
      key: result.material,
      kid: result.kid || result.id,
      algorithm: result.algorithm || result.alg,
      algorithms: result.algorithms,
      entry: result.entry || result,
    };
  }
  return { key: result, kid: undefined, algorithm: undefined, algorithms: undefined, entry: null };
}

function allowedAlgorithms(options, policy, compatibility, selection) {
  const list = options.algorithms || policy.algorithms || compatibility.allowedAlgorithms || selection?.algorithms;
  return Array.isArray(list) ? list : null;
}

function enforceAlgorithmPolicy(alg, options, policy, compatibility, selection) {
  const list = allowedAlgorithms(options, policy, compatibility, selection);
  if (list && !list.includes(alg)) throw new InvalidAlgorithmError(`Algorithm '${alg}' is not allowed for this token`);
  if (selection?.algorithm && selection.algorithm !== alg) {
    throw new InvalidAlgorithmError(`Selected key is bound to '${selection.algorithm}', not '${alg}'`);
  }
  const keyInfo = selection?.key ? classifyKey(selection.key) : null;
  const keyBoundAlgorithm = selection?.algorithm || (keyInfo?.format === 'jwk' ? keyInfo.alg : undefined);
  if (compatibility.requireAlgorithmAllowList && !list && !keyBoundAlgorithm) {
    throw new JWTConfigurationError('Production verification requires an explicit algorithms allow-list or an algorithm-bound key');
  }
  if (alg === 'EdDSA' && ['production', 'fips'].includes(compatibility.name) && options.allowLegacyEdDSA !== true) {
    throw new InvalidAlgorithmError('Legacy EdDSA is disabled; use Ed25519 or Ed448');
  }
}

async function checkRevocation(payload, header, token, options, compatibility, signal) {
  throwIfAborted(signal, 'jwt.verify.revocation');
  const required = options.revocationRequired === true || compatibility.failClosedRevocation === true;
  if (options.revocationManager && typeof options.revocationManager.check === 'function') {
    await raceWithSignal(options.revocationManager.check(payload, header, {
      token,
      tenant: options.tenant,
      issuer: payload.iss,
      type: header.typ,
      required,
      signal,
    }), signal, 'jwt.verify.revocation');
    return;
  }

  if (typeof options.isRevoked === 'function') {
    try {
      const revoked = await raceWithSignal(options.isRevoked(payload, header, { token, signal, tenant: options.tenant }), signal, 'jwt.verify.revocation');
      if (revoked) throw new TokenRevokedError();
    } catch (error) {
      if (error instanceof TokenRevokedError) throw error;
      if (required) throw compatibility.name === 'v1'
        ? new TokenRevokedError('Revocation check failed')
        : new RevocationBackendError('Revocation check failed', { cause: error });
    }
    return;
  }

  if (!options.cache) return;
  if (options.revocationNamespace || options.namespacedRevocation) {
    const manager = new RevocationManager({
      cache: options.cache,
      prefix: options.revocationPrefix || 'rawnode:jwt:revocation:',
      environment: options.environment,
      application: options.application,
      failClosed: required,
      checkLegacy: options.checkLegacyRevocation === true,
      legacyPrefix: options.legacyRevocationPrefix || 'blacklist:',
    });
    await manager.check(payload, header, { token, tenant: options.tenant, required });
    return;
  }

  if (!payload?.jti) return;
  const prefix = options.revocationPrefix || 'blacklist:';
  const cacheKey = `${prefix}${payload.jti}`;
  try {
    let value;
    if (typeof options.cache.get === 'function') value = await raceWithSignal(options.cache.get(cacheKey), signal, 'jwt.verify.revocation');
    else if (typeof options.cache.getOrFetch === 'function') value = await raceWithSignal(options.cache.getOrFetch(cacheKey, async () => null, 0), signal, 'jwt.verify.revocation');
    else if (required) throw new JWTConfigurationError('Revocation cache does not expose get()');
    if (value === true || value === 'true' || value === 1 || value === '1') throw new TokenRevokedError();
  } catch (error) {
    if (error instanceof TokenRevokedError) throw error;
    if (required) throw compatibility.name === 'v1'
      ? new TokenRevokedError('Revocation check failed')
      : new RevocationBackendError('Revocation check failed', { cause: error });
  }
}

export async function verify(token, key, options = {}) {
  const compatibility = resolveProfileFromOptions(options);
  const tokenPolicy = resolveOperationTokenPolicy(options);
  const policy = tokenPolicy.options;
  const effective = { ...(policy.verify || {}), ...policy, ...options };
  const deadline = createDeadline(effective, 'jwt.verify');
  const signal = deadline.signal;
  let alg = null;

  try {
    throwIfAborted(signal, 'jwt.verify');
    const parts = splitCompactToken(token, { ...effective, compatibilityProfile: compatibility });
    const header = parseProtectedHeader(parts.rawHeader, { ...effective, compatibilityProfile: compatibility });
    alg = header.alg;
    if (!alg || typeof alg !== 'string') throw new InvalidHeaderError('Token header missing "alg"');
    if (alg === 'none') throw new InvalidAlgorithmError('Unsecured JWTs (alg=none) are not supported');
    if (!isSupportedAlgorithm(alg)) throw new InvalidAlgorithmError(`Algorithm '${alg}' is not supported`);
    tokenPolicy.validateHeader(header, effective);

    const selection = await resolveVerificationKey(key, header, token, effective, signal);
    if (!selection.key) throw new KeyNotFoundError('No key available to verify this token');
    enforceAlgorithmPolicy(alg, effective, policy, compatibility, selection);
    assertKeyCompatible(selection.key, alg, 'verify', effective);

    const signature = parseSignature(parts.rawSignature, { ...effective, compatibilityProfile: compatibility });
    const algorithm = getAlgConfig(alg);
    if (algorithm.signatureBytes && signature.length !== algorithm.signatureBytes) {
      throw new InvalidSignatureError(`Invalid ${alg} signature length`);
    }
    const input = buildSigningInput(parts.rawHeader, parts.rawPayload);
    const keyMaterial = await getKey(selection.key, alg, 'verify', effective);

    let valid;
    try {
      valid = await raceWithSignal(getImplementation(alg).verify(alg, input, signature, keyMaterial, effective), signal, 'jwt.verify.crypto');
    } catch (cause) {
      if (cause instanceof JWTError) throw cause;
      throw new InvalidSignatureError('Signature verification failed', { cause });
    }
    if (!valid) throw new InvalidSignatureError();

    const payload = parsePayload(parts.rawPayload, { ...effective, compatibilityProfile: compatibility });
    await validateClaims(payload, effective, { operation: 'verify', header, token, signal, policy: tokenPolicy.name });
    await checkRevocation(payload, header, token, effective, compatibility, signal);

    const metadata = {
      header,
      payload,
      algorithm: alg,
      kid: header.kid || selection.kid || null,
      policy: tokenPolicy.name,
      verifiedAt: Number.isFinite(effective.clockTimestamp) ? effective.clockTimestamp : Math.floor(Date.now() / 1000),
      key: selection.entry ? { id: selection.entry.id || selection.entry.kid, status: selection.entry.status } : undefined,
    };
    emit(effective, 'jwt:verify:succeeded', { alg, kid: metadata.kid, policy: tokenPolicy.name });
    if (effective.returnMetadata === true || effective.structured === true) return metadata;
    return effective.complete ? { header, payload } : payload;
  } catch (error) {
    emit(options, 'jwt:verify:failed', { alg, code: error?.code || 'jwt_error', policy: tokenPolicy.name });
    if (error instanceof JWTError) throw error;
    if (error instanceof TypeError && error.message === 'Token must be a string') throw new InvalidTokenError(error.message, { cause: error });
    throw error;
  } finally {
    deadline.cleanup();
  }
}

export async function verifySafe(token, key, options = {}) {
  try {
    return { ok: true, value: await verify(token, key, options) };
  } catch (error) {
    return { ok: false, error };
  }
}

function emit(options, event, payload) {
  try {
    options.events?.dispatch?.(event, payload);
    options.events?.emit?.(event, payload);
    options.onEvent?.(event, payload);
  } catch {}
}
