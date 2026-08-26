'use strict';

import { createHash, createPublicKey, timingSafeEqual, verify as verifySignature } from 'node:crypto';
import { CborDecoder } from './CborDecoder.js';

const FLAG_UP = 0x01;
const FLAG_UV = 0x04;
const FLAG_AT = 0x40;

export class WebAuthnVerifier {
  constructor(options = {}) {
    this.rpId = String(options.rpId || 'localhost');
    this.origins = new Set((options.origins || []).map(normalizeOrigin));
    this.requireUserVerification = options.requireUserVerification === true;
    this.allowedAlgorithms = new Set(options.algorithms || [-7, -8, -257]);
    this.decoder = options.decoder || new CborDecoder(options.cbor || {});
  }

  verifyClientData(clientDataJSON, expected = {}) {
    const bytes = decodeBase64Url(clientDataJSON, 'clientDataJSON');
    let data;
    try { data = JSON.parse(bytes.toString('utf8')); }
    catch (cause) { throw error('PASSKEY_CLIENT_DATA_JSON', 'Passkey clientDataJSON is invalid JSON.', cause); }
    const expectedType = expected.type || 'webauthn.get';
    if (data.type !== expectedType) throw error('PASSKEY_CLIENT_DATA_TYPE', `Expected client data type [${expectedType}].`);
    const actualChallenge = decodeBase64Url(String(data.challenge || ''), 'challenge');
    const expectedChallenge = Buffer.isBuffer(expected.challenge) ? expected.challenge : decodeBase64Url(String(expected.challenge || ''), 'expected challenge');
    if (!safeEqual(actualChallenge, expectedChallenge)) throw error('PASSKEY_CHALLENGE_MISMATCH', 'Passkey challenge does not match.');
    const origin = normalizeOrigin(data.origin);
    const allowedOrigins = expected.origins ? new Set(expected.origins.map(normalizeOrigin)) : this.origins;
    if (allowedOrigins.size && !allowedOrigins.has(origin)) throw error('PASSKEY_ORIGIN_DENIED', `Passkey origin [${origin}] is not allowed.`);
    if (data.crossOrigin === true && expected.allowCrossOrigin !== true) throw error('PASSKEY_CROSS_ORIGIN', 'Cross-origin passkey operation is not allowed.');
    return { data, bytes, hash: sha256(bytes), origin };
  }

  parseAuthenticatorData(value, options = {}) {
    const bytes = Buffer.isBuffer(value) ? value : decodeBase64Url(value, 'authenticatorData');
    if (bytes.length < 37) throw error('PASSKEY_AUTH_DATA_SHORT', 'Authenticator data is too short.');
    const rpIdHash = bytes.subarray(0, 32);
    const expectedRpId = String(options.rpId || this.rpId);
    if (!safeEqual(rpIdHash, sha256(Buffer.from(expectedRpId, 'utf8')))) throw error('PASSKEY_RPID_MISMATCH', 'Authenticator RP ID hash does not match.');
    const flags = bytes[32];
    if ((flags & FLAG_UP) === 0) throw error('PASSKEY_USER_PRESENCE_REQUIRED', 'Authenticator did not prove user presence.');
    if ((options.requireUserVerification ?? this.requireUserVerification) && (flags & FLAG_UV) === 0) throw error('PASSKEY_USER_VERIFICATION_REQUIRED', 'Authenticator did not prove user verification.');
    const signCount = bytes.readUInt32BE(33);
    const output = { bytes, rpIdHash: Buffer.from(rpIdHash), flags, userPresent: !!(flags & FLAG_UP), userVerified: !!(flags & FLAG_UV), signCount, attested: !!(flags & FLAG_AT), extensions: !!(flags & 0x80) };
    if (flags & FLAG_AT) Object.assign(output, this.parseAttestedCredentialData(bytes, 37));
    return output;
  }

  parseAttestedCredentialData(authData, offset = 37) {
    if (authData.length < offset + 18) throw error('PASSKEY_ATTESTED_DATA_SHORT', 'Attested credential data is truncated.');
    const aaguid = Buffer.from(authData.subarray(offset, offset + 16));
    const credentialIdLength = authData.readUInt16BE(offset + 16);
    const credentialStart = offset + 18;
    const credentialEnd = credentialStart + credentialIdLength;
    if (credentialEnd > authData.length) throw error('PASSKEY_CREDENTIAL_ID_TRUNCATED', 'Credential ID is truncated.');
    const credentialId = Buffer.from(authData.subarray(credentialStart, credentialEnd));
    const decoded = this.decoder.decodeFirst(authData, credentialEnd);
    if (!(decoded.value instanceof Map)) throw error('PASSKEY_COSE_KEY_INVALID', 'Credential public key is not a COSE map.');
    const publicKey = coseToPublicKey(decoded.value, this.allowedAlgorithms);
    return { aaguid, credentialId, credentialIdBase64url: credentialId.toString('base64url'), credentialPublicKey: Buffer.from(authData.subarray(credentialEnd, decoded.offset)), publicKey, coseKey: decoded.value, credentialDataEnd: decoded.offset };
  }

  verifyRegistration(response = {}, expected = {}) {
    const client = this.verifyClientData(response.clientDataJSON, { ...expected, type: 'webauthn.create' });
    const attestationObject = decodeBase64Url(response.attestationObject, 'attestationObject');
    const attestation = this.decoder.decode(attestationObject);
    if (!(attestation instanceof Map)) throw error('PASSKEY_ATTESTATION_INVALID', 'Attestation object must be a CBOR map.');
    const fmt = String(attestation.get('fmt') || 'none');
    const authDataBytes = attestation.get('authData');
    const statement = attestation.get('attStmt') || new Map();
    if (!Buffer.isBuffer(authDataBytes)) throw error('PASSKEY_AUTH_DATA_MISSING', 'Attestation object is missing authenticator data.');
    const auth = this.parseAuthenticatorData(authDataBytes, expected);
    if (!auth.attested || !auth.credentialId || !auth.publicKey) throw error('PASSKEY_ATTESTED_CREDENTIAL_MISSING', 'Authenticator did not return attested credential data.');
    if (fmt !== 'none') this.verifyAttestation(fmt, statement, auth, client, expected);
    return {
      verified: true,
      credentialId: auth.credentialIdBase64url,
      credentialPublicKey: auth.credentialPublicKey.toString('base64url'),
      publicKeyJwk: auth.publicKey.export({ format: 'jwk' }),
      signCount: auth.signCount,
      aaguid: auth.aaguid.toString('hex'),
      fmt,
      transports: [...(response.transports || [])],
      userVerified: auth.userVerified,
      backupEligible: !!(auth.flags & 0x08),
      backupState: !!(auth.flags & 0x10),
      origin: client.origin,
    };
  }

  verifyAttestation(fmt, statement, auth, client, expected = {}) {
    if (fmt === 'packed') {
      const signature = statement instanceof Map ? statement.get('sig') : null;
      const alg = statement instanceof Map ? statement.get('alg') : null;
      const certificateChain = statement instanceof Map ? statement.get('x5c') : null;
      if (!signature) throw error('PASSKEY_ATTESTATION_SIGNATURE_MISSING', 'Packed attestation signature is missing.');
      if (certificateChain?.length && expected.allowAttestationCertificates !== true) throw error('PASSKEY_ATTESTATION_CERTIFICATE_UNTRUSTED', 'Certificate attestation requires an explicit trust policy.');
      const data = Buffer.concat([auth.bytes, client.hash]);
      if (!verifyWithKey(auth.publicKey, alg, data, signature)) throw error('PASSKEY_ATTESTATION_SIGNATURE_INVALID', 'Packed self-attestation signature is invalid.');
      return true;
    }
    if (fmt === 'none') return true;
    if (expected.allowedAttestationFormats?.includes(fmt) !== true) throw error('PASSKEY_ATTESTATION_FORMAT_UNSUPPORTED', `Unsupported attestation format [${fmt}].`);
    return true;
  }

  verifyAuthentication(response = {}, credential = {}, expected = {}) {
    const client = this.verifyClientData(response.clientDataJSON, { ...expected, type: 'webauthn.get' });
    const authData = decodeBase64Url(response.authenticatorData, 'authenticatorData');
    const auth = this.parseAuthenticatorData(authData, expected);
    const signature = decodeBase64Url(response.signature, 'signature');
    const key = credential.publicKey || publicKeyFromCredential(credential);
    const jwk = key.export({ format: 'jwk' });
    const inferredAlgorithm = jwk.kty === 'OKP' ? -8 : jwk.kty === 'RSA' ? -257 : -7;
    const algorithm = Number(credential.algorithm ?? credential.alg ?? inferredAlgorithm);
    const signed = Buffer.concat([authData, client.hash]);
    if (!verifyWithKey(key, algorithm, signed, signature)) throw error('PASSKEY_SIGNATURE_INVALID', 'Passkey assertion signature is invalid.');
    const previous = Number(credential.signCount ?? credential.sign_count ?? 0);
    if (auth.signCount !== 0 && previous !== 0 && auth.signCount <= previous) throw error('PASSKEY_COUNTER_REPLAY', 'Passkey signature counter did not advance.');
    return {
      verified: true,
      signCount: auth.signCount,
      userVerified: auth.userVerified,
      backupEligible: !!(auth.flags & 0x08),
      backupState: !!(auth.flags & 0x10),
      origin: client.origin,
    };
  }
}

export function coseToPublicKey(cose, allowedAlgorithms = new Set([-7, -8, -257])) {
  const kty = Number(cose.get(1));
  const alg = Number(cose.get(3));
  if (!allowedAlgorithms.has(alg)) throw error('PASSKEY_ALGORITHM_DENIED', `COSE algorithm [${alg}] is not allowed.`);
  let jwk;
  if (kty === 2) {
    const crv = Number(cose.get(-1));
    if (crv !== 1) throw error('PASSKEY_CURVE_UNSUPPORTED', `Unsupported EC2 curve [${crv}].`);
    jwk = { kty: 'EC', crv: 'P-256', x: bytes(cose.get(-2), 'x').toString('base64url'), y: bytes(cose.get(-3), 'y').toString('base64url'), alg: 'ES256', ext: true };
  } else if (kty === 1) {
    const crv = Number(cose.get(-1));
    if (crv !== 6) throw error('PASSKEY_CURVE_UNSUPPORTED', `Unsupported OKP curve [${crv}].`);
    jwk = { kty: 'OKP', crv: 'Ed25519', x: bytes(cose.get(-2), 'x').toString('base64url'), alg: 'EdDSA', ext: true };
  } else if (kty === 3) {
    jwk = { kty: 'RSA', n: bytes(cose.get(-1), 'n').toString('base64url'), e: bytes(cose.get(-2), 'e').toString('base64url'), alg: 'RS256', ext: true };
  } else throw error('PASSKEY_KEY_TYPE_UNSUPPORTED', `Unsupported COSE key type [${kty}].`);
  return createPublicKey({ key: jwk, format: 'jwk' });
}

function publicKeyFromCredential(credential) {
  if (credential.publicKeyJwk || credential.public_key_jwk) return createPublicKey({ key: credential.publicKeyJwk || credential.public_key_jwk, format: 'jwk' });
  if (credential.credentialPublicKey || credential.credential_public_key) {
    const decoder = new CborDecoder();
    const cose = decoder.decode(decodeBase64Url(credential.credentialPublicKey || credential.credential_public_key, 'credential public key'));
    return coseToPublicKey(cose);
  }
  throw error('PASSKEY_PUBLIC_KEY_MISSING', 'Passkey credential public key is unavailable.');
}
function verifyWithKey(key, algorithm, data, signature) {
  if (algorithm === -8) return verifySignature(null, data, key, signature);
  if (algorithm === -257) return verifySignature('RSA-SHA256', data, key, signature);
  return verifySignature('sha256', data, { key, dsaEncoding: 'der' }, signature);
}
function bytes(value, label) { if (!Buffer.isBuffer(value) && !(value instanceof Uint8Array)) throw error('PASSKEY_COSE_FIELD', `COSE key field [${label}] is invalid.`); return Buffer.from(value); }
function decodeBase64Url(value, label) { try { const text = String(value || ''); if (!text || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('invalid base64url'); return Buffer.from(text, 'base64url'); } catch (cause) { throw error('PASSKEY_BASE64URL', `Passkey ${label} is invalid.`, cause); } }
function normalizeOrigin(value) { try { return new URL(String(value)).origin; } catch { return String(value || '').replace(/\/$/, ''); } }
function sha256(value) { return createHash('sha256').update(value).digest(); }
function safeEqual(left, right) { const a = Buffer.from(left || []); const b = Buffer.from(right || []); return a.length === b.length && timingSafeEqual(a, b); }
function error(code, message, cause = null) { return Object.assign(new Error(message), { name: 'PasskeyVerificationError', code, status: 400, cause }); }
export default WebAuthnVerifier;
