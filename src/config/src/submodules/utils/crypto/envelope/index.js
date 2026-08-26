'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import crypto from "crypto";
import hooks from "../hooks/index.js";
import { hkdf } from "../kdf/index.js";
import { b64url } from "../util/index.js";
import { WeakParamError, PolicyViolationError, BadTagError } from "../errors/index.js";
import { encrypt, decrypt } from "../aead/index.js";

// moved import for crypto// moved import for hooks// moved import for { hkdf }// moved import for { b64url }// moved import for { WeakParamError, PolicyViolationError, BadTagError }// moved import for { encrypt, decrypt }

const OAEP = crypto.constants.RSA_PKCS1_OAEP_PADDING;

function _isRsaKey(key) { return key && key.asymmetricKeyType === 'rsa'; }
function _isX25519Key(key) { return key && key.asymmetricKeyType === 'x25519'; }

async function seal(plaintext, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const ad = o.ad ? (Buffer.isBuffer(o.ad) ? o.ad : Buffer.from(o.ad)) : null;

  if (o.rsaPub) {
    if (_isRsaKey(o.rsaPub) === false) { throw new PolicyViolationError('envelope.seal: rsaPub must be RSA'); }
    const cek = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const encCek = crypto.publicEncrypt({ key: o.rsaPub, oaepHash: 'sha256', padding: OAEP }, cek);
    const { ciphertext, tag } = await encrypt(cek, Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(String(plaintext || ''), 'utf8'), { iv, ad });
    cek.fill(0);
    const header = { alg: 'RSA-OAEP-256+A256GCM', iv: b64url.encode(iv), tag: b64url.encode(tag), kid: o.kid || undefined };
    return { header, cekEnc: encCek, iv, tag, ciphertext };
  }

  if (o.recipPub) {
    if (_isX25519Key(o.recipPub) === false) { throw new PolicyViolationError('envelope.seal: recipPub must be x25519'); }
    // ephemeral key pair
    const { publicKey: epkPub, privateKey: epkPriv } = crypto.generateKeyPairSync('x25519');
    const shared = crypto.diffieHellman({ publicKey: o.recipPub, privateKey: epkPriv });
    const salt = o.salt ? (Buffer.isBuffer(o.salt) ? o.salt : Buffer.from(o.salt)) : crypto.randomBytes(32);
    const info = Buffer.from('rawnode-config envelope x25519-hkdf-aes256gcm', 'utf8');
    const cek = await hkdf(shared, salt, info, { hash: 'sha256', length: 32 });
    const iv = crypto.randomBytes(12);
    const { ciphertext, tag } = await encrypt(cek, Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(String(plaintext || ''), 'utf8'), { iv, ad });
    cek.fill(0);
    const epkSpki = epkPub.export({ type: 'spki', format: 'der' });
    const header = {
      alg: 'X25519-HKDF-SHA256+A256GCM',
      kdf: 'hkdf',
      salt: b64url.encode(salt),
      epk: b64url.encode(epkSpki),
      iv: b64url.encode(iv),
      tag: b64url.encode(tag),
      kid: o.kid || undefined
    };
    return { header, cekEnc: null, iv, tag, ciphertext };
  }

  throw new WeakParamError('envelope.seal: recipPub|rsaPub required');
}

async function open(env, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const { header, cekEnc, ciphertext } = env || {};
  const ad = o.ad ? (Buffer.isBuffer(o.ad) ? o.ad : Buffer.from(o.ad)) : null;
  if (!header || typeof header !== 'object') { throw new WeakParamError('envelope.open: header missing'); }
  const iv = Buffer.from(Buffer.from(header.iv ? header.iv : '', 'utf8').length ? require('../util').b64url.decode(header.iv) : env.iv);
  const tag = Buffer.from(Buffer.from(header.tag ? header.tag : '', 'utf8').length ? require('../util').b64url.decode(header.tag) : env.tag);

  if (header.alg === 'RSA-OAEP-256+A256GCM') {
    if (_isRsaKey(o.rsaPriv) === false) { throw new PolicyViolationError('envelope.open: rsaPriv required'); }
    const cek = crypto.privateDecrypt({ key: o.rsaPriv, oaepHash: 'sha256', padding: OAEP }, cekEnc);
    try {
      const plain = await decrypt(cek, { iv, ciphertext, tag, ad });
      cek.fill(0);
      return plain;
    } catch (e) { throw new BadTagError('envelope.open: auth failed'); }
  }

  if (header.alg === 'X25519-HKDF-SHA256+A256GCM') {
    if (_isX25519Key(o.recipPriv) === false) { throw new PolicyViolationError('envelope.open: recipPriv required'); }
    const salt = b64url.decode(header.salt);
    const epkSpki = b64url.decode(header.epk);
    const epk = crypto.createPublicKey({ key: epkSpki, type: 'spki', format: 'der' });
    const shared = crypto.diffieHellman({ publicKey: epk, privateKey: o.recipPriv });
    const info = Buffer.from('rawnode-config envelope x25519-hkdf-aes256gcm', 'utf8');
    const cek = await hkdf(shared, salt, info, { hash: 'sha256', length: 32 });
    try {
      const plain = await decrypt(cek, { iv, ciphertext, tag, ad });
      cek.fill(0);
      return plain;
    } catch (e) { throw new BadTagError('envelope.open: auth failed'); }
  }

  throw new PolicyViolationError('envelope.open: unsupported alg');
}

export default { seal, open };


