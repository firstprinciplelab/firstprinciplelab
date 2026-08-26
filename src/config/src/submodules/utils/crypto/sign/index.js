'use strict';
import crypto from "crypto";
import hooks from "../hooks/index.js";
import { WeakParamError, PolicyViolationError } from "../errors/index.js";

// moved import for crypto// moved import for hooks// moved import for { WeakParamError, PolicyViolationError }

function _assertEdwardsKey(key, type) {
  if (!key || typeof key !== 'object') { throw new WeakParamError(`ed25519 ${type} key required`); }
  if (key.asymmetricKeyType !== 'ed25519') { throw new PolicyViolationError('Key must be ed25519'); }
}

function _assertRsaKey(key, type) {
  if (!key || typeof key !== 'object') { throw new WeakParamError(`RSA ${type} key required`); }
  if (key.asymmetricKeyType !== 'rsa') { throw new PolicyViolationError('Key must be RSA'); }
  const det = key.asymmetricKeyDetails || {};
  if (typeof det.modulusLength === 'number' && det.modulusLength < 3072) {
    throw new PolicyViolationError('RSA modulus too small');
  }
}

async function ed25519(privateKey, data) {
  _assertEdwardsKey(privateKey, 'private');
  const msg = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ''), 'utf8');
  const start = process.hrtime.bigint();
  const sig = crypto.sign(null, msg, privateKey);
  hooks.emitMetric('crypto_sign_total', { alg: 'ed25519' }, 1);
  hooks.emit('afterSign', { op: 'sign.ed25519', durationNs: Number(process.hrtime.bigint() - start) });
  return sig;
}

async function ed25519verify(publicKey, data, sig) {
  _assertEdwardsKey(publicKey, 'public');
  const msg = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ''), 'utf8');
  const ok = crypto.verify(null, msg, publicKey, Buffer.isBuffer(sig) ? sig : Buffer.from(sig));
  hooks.emitMetric('crypto_verify_total', { alg: 'ed25519' }, ok ? 1 : 0);
  return ok;
}

async function rsaPss(privateKey, data, opts) {
  _assertRsaKey(privateKey, 'private');
  const o = opts && typeof opts === 'object' ? opts : {};
  const saltLength = typeof o.saltLength === 'number' ? o.saltLength : crypto.constants.RSA_PSS_SALTLEN_DIGEST;
  const msg = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ''), 'utf8');
  const sig = crypto.sign('sha256', msg, { key: privateKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength });
  hooks.emitMetric('crypto_sign_total', { alg: 'rsa-pss-sha256' }, 1);
  return sig;
}

async function rsaPssVerify(publicKey, data, sig, opts) {
  _assertRsaKey(publicKey, 'public');
  const o = opts && typeof opts === 'object' ? opts : {};
  const saltLength = typeof o.saltLength === 'number' ? o.saltLength : crypto.constants.RSA_PSS_SALTLEN_DIGEST;
  const msg = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ''), 'utf8');
  const ok = crypto.verify('sha256', msg, { key: publicKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength }, Buffer.isBuffer(sig) ? sig : Buffer.from(sig));
  hooks.emitMetric('crypto_verify_total', { alg: 'rsa-pss-sha256' }, ok ? 1 : 0);
  return ok;
}

export default {
  sign: { ed25519, rsaPss },
  verify: { ed25519: ed25519verify, rsaPss: rsaPssVerify }
};


