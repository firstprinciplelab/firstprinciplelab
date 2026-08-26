'use strict';
import crypto from "crypto";
import { WeakParamError, PolicyViolationError } from "../errors/index.js";

// moved import for crypto// moved import for { WeakParamError, PolicyViolationError }

function importKey(src, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const type = o.type === 'private' ? 'private' : 'public';
  const fmt = o.format || 'pem';

  if (fmt === 'pem' || fmt === 'der') {
    const format = fmt;
    if (type === 'private') {
      const key = crypto.createPrivateKey({ key: src.pem || src.der || src, format, type: 'pkcs8' });
      return key;
    } else {
      const key = crypto.createPublicKey({ key: src.pem || src.der || src, format, type: 'spki' });
      return key;
    }
  }
  if (fmt === 'jwk') {
    if (type === 'private') { return crypto.createPrivateKey({ key: src.jwk || src, format: 'jwk' }); }
    return crypto.createPublicKey({ key: src.jwk || src, format: 'jwk' });
  }
  throw new WeakParamError('importKey: unsupported format');
}

function exportKey(key, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const format = o.format || 'pem';
  if (format === 'pem') {
    if (key.type === 'private') { return key.export({ type: 'pkcs8', format: 'pem' }); }
    return key.export({ type: 'spki', format: 'pem' });
  }
  if (format === 'der') {
    if (key.type === 'private') { return key.export({ type: 'pkcs8', format: 'der' }); }
    return key.export({ type: 'spki', format: 'der' });
  }
  if (format === 'jwk') {
    return key.export({ format: 'jwk' });
  }
  throw new WeakParamError('exportKey: unsupported format');
}

function fingerprint(key, algo = 'sha256') {
  const lower = String(algo || '').toLowerCase();
  if (lower !== 'sha256' && lower !== 'sha512') { throw new PolicyViolationError('fingerprint: allowed algo sha256|sha512'); }
  const der = (key.type === 'private')
    ? key.export({ type: 'pkcs8', format: 'der' })
    : key.export({ type: 'spki', format: 'der' });
  const h = crypto.createHash(lower).update(der).digest('hex');
  return h;
}

export default { importKey, exportKey, fingerprint };


