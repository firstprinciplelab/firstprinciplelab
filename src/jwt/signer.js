'use strict';

import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { encodeJSON, encode, decode } from './utils/base64.js';
import { getImplementation, isSupportedAlgorithm } from './algs/index.js';
import { getKey, assertKeyCompatible } from './utils/key-cache.js';
import { InvalidAlgorithmError, InvalidHeaderError, InvalidSignatureError, JWTConfigurationError, JWTError, TokenTooLargeError } from './utils/errors.js';
import { parseTimespan, secondsNow } from './utils/timespan.js';
import { assertBoundedJson, isPlainObject } from './utils/object.js';
import { validateCriticalHeaders } from './security/TokenParser.js';
import { validateClaims } from './security/ClaimValidator.js';
import { resolveProfileFromOptions } from './compatibility/CompatibilityProfile.js';
import { resolveOperationTokenPolicy } from './policy/resolve.js';
import { createDeadline, raceWithSignal, throwIfAborted } from './utils/abort.js';

function buildSigningInput(encodedHeader, encodedPayload) {
  const headerLength = Buffer.byteLength(encodedHeader);
  const payloadLength = Buffer.byteLength(encodedPayload);
  const output = Buffer.allocUnsafe(headerLength + 1 + payloadLength);
  output.write(encodedHeader, 0, headerLength, 'utf8');
  output[headerLength] = 46;
  output.write(encodedPayload, headerLength + 1, payloadLength, 'utf8');
  return output;
}

async function resolveSigningKey(input, alg, header, payload, options, signal) {
  let result = input;
  const resolver = options.signingKeyResolver || options.keyResolver;
  if (typeof resolver === 'function') {
    result = await raceWithSignal(resolver({ alg, header, payload, usage: 'sign', signal }), signal, 'jwt.sign.keyResolver');
  } else if (result && typeof result.selectForSign === 'function') {
    result = await raceWithSignal(result.selectForSign({ alg, header, payload, purpose: options.purpose || options.tokenProfile, signal }), signal, 'jwt.sign.keyRing');
  } else if (result && typeof result.selectSigningKey === 'function') {
    result = await raceWithSignal(result.selectSigningKey({ alg, header, payload, purpose: options.purpose || options.tokenProfile, signal }), signal, 'jwt.sign.keyRing');
  } else if (result && typeof result.getSigningKey === 'function') {
    result = await raceWithSignal(result.getSigningKey(alg, header, payload, { signal }), signal, 'jwt.sign.keyStore');
  }

  if (result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'material')) {
    return {
      key: result.material,
      kid: result.kid || result.id,
      algorithm: result.algorithm || result.alg,
      externalSigner: result.signer || result.externalSigner,
      entry: result.entry || result,
    };
  }
  return { key: result, kid: undefined, algorithm: undefined, externalSigner: undefined, entry: null };
}

function normalizeExternalSignature(value) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  if (typeof value === 'string') {
    try { return decode(value, { strict: true }); }
    catch (cause) { throw new InvalidSignatureError('External signer returned an invalid Base64URL signature', { cause }); }
  }
  if (value && typeof value === 'object' && value.signature !== undefined) return normalizeExternalSignature(value.signature);
  throw new InvalidSignatureError('External signer returned unsupported signature material');
}

export async function sign(payload, key, options = {}) {
  if (!isPlainObject(payload)) throw new JWTError('JWT payload must be an object');

  const compatibility = resolveProfileFromOptions(options);
  const tokenPolicy = resolveOperationTokenPolicy(options);
  const policy = tokenPolicy.options;
  const effective = { ...(policy.sign || {}), ...options };
  const alg = effective.alg || effective.algorithm || policy.algorithm || (Array.isArray(policy.algorithms) && policy.algorithms.length === 1 ? policy.algorithms[0] : 'HS256');
  if (!isSupportedAlgorithm(alg)) throw new InvalidAlgorithmError(`Algorithm '${alg}' is not supported`);
  const allowedAlgorithms = effective.algorithms || policy.algorithms || compatibility.allowedAlgorithms;
  if (Array.isArray(allowedAlgorithms) && !allowedAlgorithms.includes(alg)) {
    throw new InvalidAlgorithmError(`Algorithm '${alg}' is not allowed for this token`);
  }
  if (alg === 'EdDSA' && ['production', 'fips'].includes(compatibility.name) && effective.allowLegacyEdDSA !== true) {
    throw new InvalidAlgorithmError('Legacy EdDSA is disabled; use Ed25519 or Ed448');
  }

  const deadline = createDeadline(effective, 'jwt.sign');
  const signal = deadline.signal;
  try {
    throwIfAborted(signal, 'jwt.sign');
    const outPayload = effective.mutatePayload ? payload : { ...payload };
    const now = secondsNow(effective.clockTimestamp);
    if (!effective.noTimestamp && outPayload.iat === undefined) outPayload.iat = now;
    if (effective.issuer !== undefined && outPayload.iss === undefined) outPayload.iss = effective.issuer;
    if (effective.subject !== undefined && outPayload.sub === undefined) outPayload.sub = effective.subject;
    if (effective.audience !== undefined && outPayload.aud === undefined) outPayload.aud = effective.audience;
    if (effective.nonce !== undefined && outPayload.nonce === undefined) outPayload.nonce = effective.nonce;
    if (effective.jwtid !== undefined && outPayload.jti === undefined) outPayload.jti = effective.jwtid === true ? randomUUID() : String(effective.jwtid);
    if ((policy.requireJti || effective.requireJti) && outPayload.jti === undefined) outPayload.jti = randomUUID();

    const defaultTtl = effective.expiresIn ?? policy.defaultTtl;
    if (defaultTtl !== undefined) {
      if (outPayload.exp !== undefined) throw new JWTError('Payload already has "exp"; do not use expiresIn at the same time');
      outPayload.exp = now + parseTimespan(defaultTtl, { name: 'expiresIn' });
    }
    if (effective.notBefore !== undefined) {
      if (outPayload.nbf !== undefined) throw new JWTError('Payload already has "nbf"; do not use notBefore at the same time');
      outPayload.nbf = now + parseTimespan(effective.notBefore, { name: 'notBefore' });
    }

    assertBoundedJson(outPayload, { ...compatibility.limits, ...(effective.limits || {}) }, {
      rejectDangerousKeys: effective.rejectDangerousKeys ?? compatibility.rejectDangerousKeys,
    });

    const initialHeader = {
      typ: effective.typ ?? policy.typ ?? 'JWT',
      ...(effective.header || {}),
      alg,
    };
    validateCriticalHeaders(initialHeader, effective);
    if (!isPlainObject(initialHeader)) throw new InvalidHeaderError('JWT header must be an object');
    assertBoundedJson(initialHeader, { ...compatibility.limits, ...(effective.limits || {}) }, {
      rejectDangerousKeys: effective.rejectDangerousKeys ?? compatibility.rejectDangerousKeys,
    });

    const selection = await resolveSigningKey(key, alg, initialHeader, outPayload, effective, signal);
    if (!selection.key && !selection.externalSigner && !effective.externalSigner) throw new JWTConfigurationError('No signing key is configured');
    if (selection.algorithm && selection.algorithm !== alg) throw new InvalidAlgorithmError(`Selected key is bound to ${selection.algorithm}, not ${alg}`);
    const header = { ...initialHeader };
    const requestedKid = effective.keyid ?? effective.kid ?? selection.kid;
    if (requestedKid !== undefined && header.kid === undefined) header.kid = String(requestedKid);
    tokenPolicy.validateHeader(header, effective);

    await validateClaims(outPayload, {
      ...policy,
      ...effective,
      // Signing helpers create these claims; they are not verification expectations.
      issuer: undefined,
      subject: undefined,
      audience: undefined,
      jwtid: undefined,
      nonce: undefined,
      authorizedParty: undefined,
      clientId: undefined,
      sessionId: undefined,
      ignoreExpiration: effective.validateExpirationBeforeSign !== true,
      ignoreNotBefore: effective.validateNotBeforeBeforeSign !== true,
    }, { operation: 'sign', header, now });

    const encodedHeader = encodeJSON(header);
    const encodedPayload = encodeJSON(outPayload);
    const input = buildSigningInput(encodedHeader, encodedPayload);
    let signature;
    const externalSigner = selection.externalSigner || effective.externalSigner;
    if (externalSigner) {
      const request = { alg, signingInput: input, header, payload: outPayload, keyId: header.kid, signal, key: selection.key, entry: selection.entry };
      const result = typeof externalSigner === 'function'
        ? await raceWithSignal(externalSigner(request), signal, 'jwt.sign.externalSigner')
        : await raceWithSignal(externalSigner.sign(request), signal, 'jwt.sign.externalSigner');
      signature = normalizeExternalSignature(result);
    } else {
      assertKeyCompatible(selection.key, alg, 'sign', effective);
      const keyMaterial = await getKey(selection.key, alg, 'sign', effective);
      signature = await raceWithSignal(getImplementation(alg).sign(alg, input, keyMaterial, effective), signal, 'jwt.sign.crypto');
    }

    const encodedSignature = encode(signature);
    const token = `${encodedHeader}.${encodedPayload}.${encodedSignature}`;
    const maxTokenBytes = (effective.limits || {}).maxTokenBytes ?? compatibility.limits.maxTokenBytes;
    if (Buffer.byteLength(token, 'utf8') > maxTokenBytes) throw new TokenTooLargeError(`Signed JWT exceeds ${maxTokenBytes} bytes`);
    emit(effective, 'jwt:sign:succeeded', { alg, kid: header.kid || null, policy: tokenPolicy.name, bytes: Buffer.byteLength(token) });
    return effective.complete === true ? { token, header, payload: outPayload, signature, alg, kid: header.kid } : token;
  } catch (error) {
    emit(effective, 'jwt:sign:failed', { alg: options.alg || options.algorithm || null, code: error?.code || 'jwt_error' });
    throw error;
  } finally {
    deadline.cleanup();
  }
}

function emit(options, event, payload) {
  try {
    options.events?.dispatch?.(event, payload);
    options.events?.emit?.(event, payload);
    options.onEvent?.(event, payload);
  } catch {}
}
