'use strict';

import * as crypto from 'node:crypto';
import { hashError } from '../errors/HashError.js';
import { toOwnedBuffer, zeroize } from '../enc/Encoding.js';

const DOMAIN = Buffer.from('rawnode:password:v2\0', 'utf8');
const NULL_BYTE = Buffer.from([0]);

export function preprocessPassword(password, pepper, policy) {
  const input = encodePasswordInput(password, policy);
  const pepperInput = encodePepperInput(pepper, policy);
  const hasPepper = pepperInput.configured;
  const pepperCopy = pepperInput.secret;
  const maximum = policy.limits?.maxPasswordBytes ?? 1024 * 1024;
  if (input.length > maximum) {
    zeroize(input, pepperCopy);
    throw hashError('OversizeError', `Password input exceeds ${maximum} bytes`);
  }

  let message;
  let secret;
  try {
    switch (policy.pepperMode) {
      case 'none':
        message = Buffer.from(input);
        break;
      case 'append':
        message = hasPepper ? Buffer.concat([input, pepperCopy]) : Buffer.from(input);
        break;
      case 'prefix-null':
        message = hasPepper ? Buffer.concat([pepperCopy, NULL_BYTE, input]) : Buffer.from(input);
        break;
      case 'hmac-sha512':
        message = hasPepper
          ? crypto.createHmac('sha512', pepperCopy).update(DOMAIN).update(input).digest()
          : crypto.createHash('sha512').update(DOMAIN).update(input).digest();
        break;
      case 'argon2-secret':
        message = Buffer.from(input);
        secret = hasPepper ? Buffer.from(pepperCopy) : undefined;
        break;
      default:
        throw hashError('PolicyViolationError', `Unsupported pepper preprocessing mode: ${policy.pepperMode}`);
    }

    if (message.length > maximum && policy.pepperMode !== 'hmac-sha512') {
      throw hashError('OversizeError', `Preprocessed password exceeds ${maximum} bytes`);
    }
    return {
      message,
      secret,
      normalization: policy.normalization,
      inputMode: policy.inputMode,
      pepperMode: policy.pepperMode,
    };
  } catch (error) {
    zeroize(message, secret);
    throw error;
  } finally {
    zeroize(input, pepperCopy);
  }
}

function encodePasswordInput(value, policy) {
  const mode = policy.inputMode || 'normalized-v2';
  if (mode === 'focused-v1') {
    if (value == null) return Buffer.alloc(0);
    if (typeof value === 'string') return Buffer.from(value.normalize('NFKC'), 'utf8');
    if (Buffer.isBuffer(value)) return Buffer.from(value.toString('utf8'), 'utf8');
    return Buffer.from(String(value).normalize('NFKC'), 'utf8');
  }

  if (mode === 'buffer-or-string-v1') {
    if (Buffer.isBuffer(value)) return Buffer.from(value);
    return Buffer.from(String(value), 'utf8');
  }

  if (mode === 'normalized-v2') {
    if (value == null) throw hashError('PolicyViolationError', 'Password must be a string, Buffer, ArrayBuffer, or TypedArray');
    if (Buffer.isBuffer(value) || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return toOwnedBuffer(value);
    const text = typeof value === 'string' ? value : String(value);
    return Buffer.from(policy.normalization === 'none' ? text : text.normalize(policy.normalization || 'NFKC'), 'utf8');
  }

  throw hashError('HashConfigurationError', `Unsupported password input mode: ${mode}`);
}

function encodePepperInput(value, policy) {
  const entry = value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'secret')
    ? value
    : { secret: value, sourceType: typeof value === 'string' ? 'string' : 'bytes' };
  if (entry.secret === undefined) return { configured: false, secret: undefined };

  const raw = toOwnedBuffer(entry.secret);
  if (policy.pepperInputMode === 'focused-v1' && entry.sourceType === 'string') {
    try { return { configured: true, secret: Buffer.from(raw.toString('utf8').normalize('NFKC'), 'utf8') }; }
    finally { zeroize(raw); }
  }
  return { configured: true, secret: raw };
}

export default preprocessPassword;
