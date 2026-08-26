'use strict';

import { hexDecode } from '../enc/Encoding.js';
import { hashError } from '../errors/HashError.js';

const DIGEST = /^[A-Za-z0-9_-]{1,32}$/;
const HEX_SALT = /^[0-9a-fA-F]{2,4096}$/;
const DECIMAL = /^(0|[1-9][0-9]*)$/;

export class LegacyCodec {
  constructor(options = {}) {
    this.maxValueBytes = options.maxValueBytes ?? 16 * 1024;
  }

  parse(value) {
    if (typeof value !== 'string' || value.length === 0) throw hashError('DecodeError', 'Legacy hash must be a non-empty string');
    if (Buffer.byteLength(value, 'utf8') > this.maxValueBytes) throw hashError('OversizeError', 'Legacy hash exceeds the configured maximum size');
    const parts = value.split(':');

    if (parts[0] === 'scrypt' && parts.length === 7) {
      const [, nValue, rValue, pValue, keyLengthValue, saltText, digestHex] = parts;
      const N = decimal(nValue, 'scrypt.N');
      const r = decimal(rValue, 'scrypt.r');
      const p = decimal(pValue, 'scrypt.p');
      const keyLen = decimal(keyLengthValue, 'scrypt.keyLen');
      const hash = hexDecode(digestHex, { minBytes: 16, maxBytes: 1024 });
      if (keyLen !== hash.length) throw hashError('DecodeError', 'Legacy scrypt key length does not match the stored digest');
      if (!HEX_SALT.test(saltText)) throw hashError('DecodeError', 'Invalid legacy scrypt salt');
      return {
        format: 'legacy-scrypt-v1', algorithm: 'scrypt',
        params: { N, r, p, keyLen, ln: integerLog2(N) },
        salt: Buffer.from(saltText, 'utf8'), saltText, hash, raw: value,
      };
    }

    if (parts[0] === 'scrypt' && parts.length === 3) {
      const [, saltHex, digestHex] = parts;
      if (!HEX_SALT.test(saltHex)) throw hashError('DecodeError', 'Invalid AuthCrypto scrypt salt');
      const hash = hexDecode(digestHex, { minBytes: 16, maxBytes: 1024 });
      return {
        format: 'auth-scrypt-v1', algorithm: 'scrypt',
        params: { N: null, r: null, p: null, keyLen: hash.length },
        salt: hexDecode(saltHex, { minBytes: 8, maxBytes: 1024 }), saltText: saltHex, hash, raw: value,
      };
    }

    if (parts.length === 5) {
      const [iterationsValue, keyLengthValue, digest, saltText, digestHex] = parts;
      const iter = decimal(iterationsValue, 'pbkdf2.iterations');
      const keyLen = decimal(keyLengthValue, 'pbkdf2.keyLen');
      if (!DIGEST.test(digest)) throw hashError('DecodeError', 'Invalid legacy PBKDF2 digest');
      if (!HEX_SALT.test(saltText)) throw hashError('DecodeError', 'Invalid legacy PBKDF2 salt');
      const hash = hexDecode(digestHex, { minBytes: 16, maxBytes: 1024 });
      if (keyLen !== hash.length) throw hashError('DecodeError', 'Legacy PBKDF2 key length does not match the stored digest');
      return {
        format: 'legacy-pbkdf2-v1', algorithm: 'pbkdf2',
        params: { iter, keyLen, digest },
        // Original app code generated a hex-looking string then used it as UTF-8 salt.
        salt: Buffer.from(saltText, 'utf8'), saltText, hash, raw: value,
      };
    }

    throw hashError('DecodeError', 'Unsupported legacy password hash format');
  }

  serializePbkdf2(entry) {
    return `${entry.params.iter}:${entry.params.keyLen}:${entry.params.digest}:${entry.saltText}:${entry.hash.toString('hex')}`;
  }

  serializeScrypt(entry) {
    return `scrypt:${entry.params.N}:${entry.params.r}:${entry.params.p}:${entry.params.keyLen}:${entry.saltText}:${entry.hash.toString('hex')}`;
  }

  serializeAuthScrypt(entry) {
    return `scrypt:${entry.salt.toString('hex')}:${entry.hash.toString('hex')}`;
  }
}

function decimal(value, name) {
  if (!DECIMAL.test(String(value))) throw hashError('DecodeError', `${name} must be an unsigned decimal integer`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) throw hashError('DecodeError', `${name} is outside the accepted range`);
  return number;
}

function integerLog2(value) {
  const result = Math.log2(value);
  if (!Number.isInteger(result)) throw hashError('DecodeError', 'Legacy scrypt.N must be a power of two');
  return result;
}

export default LegacyCodec;
