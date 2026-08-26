'use strict';
import crypto from "crypto";
import hooks from "../hooks/index.js";
import { stableStringify, b64url, ctEqual } from "../util/index.js";
import { WeakParamError, PolicyViolationError, BadTagError } from "../errors/index.js";
import { encrypt, decrypt } from "../aead/index.js";

// moved import for crypto// moved import for hooks// moved import for { stableStringify, b64url, ctEqual }// moved import for { WeakParamError, PolicyViolationError, BadTagError }// moved import for { encrypt, decrypt }

const VERSION = 'v1';

// PASETO-inspired compact: v1.purpose.payload.footer
// - local: payload = b64url( IV(12) || CT || TAG(16) ); AEAD with AAD = "v1.local." + footer
// - public: payload = b64url( UTF8(JSON) || SIG(64) ); signed over preAuth("v1.public.", payloadJSON, footer)
function _encodeFooter(footerObj) {
  if (!footerObj) { return ''; }
  const s = stableStringify(footerObj);
  return b64url.encode(Buffer.from(s, 'utf8'));
}
function _preAuth(parts) {
  // PASETO preAuth encoding (lengths + parts) is robust; here we keep simple and deterministic
  return Buffer.from(parts.join(''), 'utf8');
}

async function issue(payload, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const purpose = o.purpose === 'public' ? 'public' : 'local';
  const nowSec = Math.floor(Date.now() / 1000);
  const claims = { iat: nowSec };
  if (typeof o.nbfSec === 'number') { claims.nbf = nowSec + (o.nbfSec | 0); }
  if (typeof o.expSec === 'number') { claims.exp = nowSec + (o.expSec | 0); }
  if (o.kid) { claims.kid = o.kid; }
  const body = Object.assign({}, payload || {}, claims);
  const footer = o.kid ? { kid: o.kid } : undefined;
  const footerSeg = _encodeFooter(footer);

  if (purpose === 'local') {
    if (!o.key || (Buffer.isBuffer(o.key) === false) || o.key.length !== 32) {
      throw new WeakParamError('token.issue local: 32-byte key required');
    }
    const aad = Buffer.from(`v1.local.${footerSeg}`, 'utf8');
    const msg = Buffer.from(stableStringify(body), 'utf8');
    const { iv, ciphertext, tag } = await encrypt(o.key, msg, { iv: undefined, ad: aad, tagLength: 16 });
    const packed = Buffer.concat([iv, ciphertext, tag]);
    const payloadSeg = b64url.encode(packed);
    return `${VERSION}.local.${payloadSeg}.${footerSeg}`;
  }

  // public
  if (!o.key || o.key.asymmetricKeyType !== 'ed25519' || o.key.type !== 'private') {
    throw new WeakParamError('token.issue public: Ed25519 private key required');
  }
  const payloadJson = Buffer.from(stableStringify(body), 'utf8');
  const preAuth = _preAuth([`${VERSION}.public.`, payloadJson.toString('utf8'), footerSeg ? '.' + footerSeg : '' ]);
  const sig = crypto.sign(null, preAuth, o.key); // 64 bytes
  const packed = Buffer.concat([payloadJson, sig]);
  const payloadSeg = b64url.encode(packed);
  return `${VERSION}.public.${payloadSeg}.${footerSeg}`;
}

async function verify(token, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (typeof token !== 'string') { throw new WeakParamError('token.verify: token must be string'); }
  const parts = token.split('.');
  if (parts.length < 3) { throw new WeakParamError('token.verify: malformed'); }
  const [ver, purpose, payloadSeg, footerSegRaw] = parts;
  if (ver !== VERSION) { throw new PolicyViolationError('token.verify: version mismatch'); }
  const footerSeg = footerSegRaw || '';
  const nowSec = typeof o.now === 'number' ? o.now : Math.floor(Date.now() / 1000);

  if (purpose === 'local') {
    if (!o.key || (Buffer.isBuffer(o.key) === false) || o.key.length !== 32) {
      throw new WeakParamError('token.verify local: 32-byte key required');
    }
    const blob = b64url.decode(payloadSeg);
    if (blob.length < 12 + 16) { throw new WeakParamError('token.verify local: payload too small'); }
    const iv = blob.subarray(0, 12);
    const tag = blob.subarray(blob.length - 16);
    const ct = blob.subarray(12, blob.length - 16);
    const aad = Buffer.from(`v1.local.${footerSeg}`, 'utf8');
    let msg;
    try {
      msg = await decrypt(o.key, { iv, ciphertext: ct, tag, ad: aad });
    } catch (_e) {
      throw new BadTagError('token.verify: auth failed');
    }
    const payload = JSON.parse(msg.toString('utf8'));
    if (payload.nbf && nowSec < payload.nbf) { throw new PolicyViolationError('token.verify: not before violation'); }
    if (payload.exp && nowSec > payload.exp) { throw new PolicyViolationError('token.verify: token expired'); }
    return { payload, footer: footerSeg ? JSON.parse(Buffer.from(b64url.decode(footerSeg)).toString('utf8')) : undefined };
  }

  if (purpose === 'public') {
    if (!o.key || o.key.asymmetricKeyType !== 'ed25519' || o.key.type !== 'public') {
      throw new WeakParamError('token.verify public: Ed25519 public key required');
    }
    const blob = b64url.decode(payloadSeg);
    if (blob.length < 64) { throw new WeakParamError('token.verify public: payload too small'); }
    const msg = blob.subarray(0, blob.length - 64);
    const sig = blob.subarray(blob.length - 64);
    const preAuth = Buffer.from(`${VERSION}.public.${msg.toString('utf8')}${footerSeg ? '.' + footerSeg : ''}`, 'utf8');
    const ok = crypto.verify(null, preAuth, o.key, sig);
    if (ok === false) { throw new BadTagError('token.verify: signature invalid'); }
    const payload = JSON.parse(msg.toString('utf8'));
    if (payload.nbf && nowSec < payload.nbf) { throw new PolicyViolationError('token.verify: not before violation'); }
    if (payload.exp && nowSec > payload.exp) { throw new PolicyViolationError('token.verify: token expired'); }
    return { payload, footer: footerSeg ? JSON.parse(Buffer.from(b64url.decode(footerSeg)).toString('utf8')) : undefined };
  }

  throw new PolicyViolationError('token.verify: unsupported purpose');
}

export default { issue, verify };


