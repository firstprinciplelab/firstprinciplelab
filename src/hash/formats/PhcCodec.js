'use strict';

import { b64urlDecode, b64urlEncode } from '../enc/Encoding.js';
import { hashError } from '../errors/HashError.js';

const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const PARAM_VALUE = /^[A-Za-z0-9._:-]{1,128}$/;
const DECIMAL = /^(0|[1-9][0-9]*)$/;

export class PhcCodec {
  constructor(options = {}) {
    this.limits = Object.freeze({
      maxPhcBytes: options.maxPhcBytes ?? 4096,
      minSaltBytes: options.minSaltBytes ?? 8,
      maxSaltBytes: options.maxSaltBytes ?? 1024,
      minHashBytes: options.minHashBytes ?? 16,
      maxHashBytes: options.maxHashBytes ?? 1024,
      allowUnknownParameters: options.allowUnknownParameters === true,
    });
  }

  parse(value, options = {}) {
    if (typeof value !== 'string') throw hashError('DecodeError', 'PHC value must be a string');
    if (Buffer.byteLength(value, 'utf8') > (options.maxPhcBytes ?? this.limits.maxPhcBytes)) {
      throw hashError('OversizeError', 'PHC value exceeds the configured maximum length');
    }
    if (!value.startsWith('$')) throw hashError('DecodeError', 'PHC value must begin with "$"');
    const parts = value.split('$');
    const id = parts[1];
    if (id === 'argon2id') return this._parseArgon2(parts, value, options);
    if (id === 'scrypt' || id === 'pbkdf2-sha256') return this._parseClassic(parts, value, options);
    throw hashError('DecodeError', `Unsupported PHC id: ${id || '<empty>'}`);
  }

  serialize(entry, options = {}) {
    if (!entry || typeof entry !== 'object') throw hashError('PolicyViolationError', 'PHC entry must be an object');
    const algorithm = entry.algorithm || entry.algo;
    if (algorithm === 'scrypt') return this._serializeScrypt(entry, options);
    if (algorithm === 'pbkdf2') return this._serializePbkdf2(entry, options);
    if (algorithm === 'argon2id') return this._serializeArgon2(entry, options);
    throw hashError('PolicyViolationError', `Cannot serialize unsupported PHC algorithm: ${algorithm}`);
  }

  inspect(value) {
    const parsed = this.parse(value);
    return Object.freeze({
      format: 'phc',
      algorithm: parsed.algorithm,
      id: parsed.id,
      version: parsed.version ?? null,
      params: Object.freeze({ ...parsed.params }),
      metadata: Object.freeze({ ...parsed.metadata }),
      saltBytes: parsed.salt.length,
      hashBytes: parsed.hash.length,
    });
  }

  _parseClassic(parts, raw, options) {
    if (parts.length !== 5 || parts[0] !== '') throw hashError('DecodeError', 'Invalid PHC structure');
    const id = parts[1];
    const rawParams = parseParameterString(parts[2]);
    const allowed = id === 'scrypt'
      ? new Set(['ln', 'r', 'p', 'kid', 'pv', 'pr', 'pm', 'nm'])
      : new Set(['iter', 'kid', 'pv', 'pr', 'pm', 'nm']);
    this._assertKnown(rawParams, allowed, options);

    const salt = this._decodeSalt(parts[3]);
    const hash = this._decodeHash(parts[4]);
    const metadata = parseMetadata(rawParams);

    if (id === 'scrypt') {
      return {
        format: 'phc', id, algorithm: 'scrypt', version: null,
        params: {
          ln: integerParam(rawParams, 'ln'),
          r: integerParam(rawParams, 'r'),
          p: integerParam(rawParams, 'p'),
          dkLen: hash.length,
        },
        metadata, salt, hash, raw,
      };
    }

    return {
      format: 'phc', id, algorithm: 'pbkdf2', version: null,
      params: { iter: integerParam(rawParams, 'iter'), digest: 'sha256', dkLen: hash.length },
      metadata, salt, hash, raw,
    };
  }

  _parseArgon2(parts, raw, options) {
    if (parts.length !== 6 || parts[0] !== '') throw hashError('DecodeError', 'Invalid Argon2 PHC structure');
    const versionParams = parseParameterString(parts[2]);
    if (Object.keys(versionParams).length !== 1) throw hashError('DecodeError', 'Argon2 version field must contain only v');
    const version = integerParam(versionParams, 'v');
    if (version !== 19) throw hashError('DecodeError', `Unsupported Argon2 version: ${version}`);

    const rawParams = parseParameterString(parts[3]);
    this._assertKnown(rawParams, new Set(['m', 't', 'p', 'kid', 'pv', 'pr', 'pm', 'nm']), options);
    const hash = this._decodeHash(parts[5]);
    return {
      format: 'phc', id: 'argon2id', algorithm: 'argon2id', version,
      params: {
        memory: integerParam(rawParams, 'm'),
        passes: integerParam(rawParams, 't'),
        parallelism: integerParam(rawParams, 'p'),
        tagLength: hash.length,
        version,
      },
      metadata: parseMetadata(rawParams),
      salt: this._decodeSalt(parts[4]),
      hash,
      raw,
    };
  }

  _serializeScrypt(entry, options) {
    const params = entry.params || {};
    const pieces = [
      `ln=${safeInteger(params.ln, 'scrypt.ln')}`,
      `r=${safeInteger(params.r, 'scrypt.r')}`,
      `p=${safeInteger(params.p, 'scrypt.p')}`,
    ];
    appendMetadata(pieces, entry.metadata, options);
    return `$scrypt$${pieces.join(',')}$${b64urlEncode(entry.salt)}$${b64urlEncode(entry.hash)}`;
  }

  _serializePbkdf2(entry, options) {
    const pieces = [`iter=${safeInteger(entry.params?.iter, 'pbkdf2.iter')}`];
    appendMetadata(pieces, entry.metadata, options);
    return `$pbkdf2-sha256$${pieces.join(',')}$${b64urlEncode(entry.salt)}$${b64urlEncode(entry.hash)}`;
  }

  _serializeArgon2(entry, options) {
    const params = entry.params || {};
    const version = safeInteger(params.version ?? entry.version ?? 19, 'argon2id.version');
    const pieces = [
      `m=${safeInteger(params.memory, 'argon2id.memory')}`,
      `t=${safeInteger(params.passes, 'argon2id.passes')}`,
      `p=${safeInteger(params.parallelism, 'argon2id.parallelism')}`,
    ];
    appendMetadata(pieces, entry.metadata, options);
    return `$argon2id$v=${version}$${pieces.join(',')}$${b64urlEncode(entry.salt)}$${b64urlEncode(entry.hash)}`;
  }

  _decodeSalt(value) {
    return b64urlDecode(value, { canonical: true, minBytes: this.limits.minSaltBytes, maxBytes: this.limits.maxSaltBytes });
  }

  _decodeHash(value) {
    return b64urlDecode(value, { canonical: true, minBytes: this.limits.minHashBytes, maxBytes: this.limits.maxHashBytes });
  }

  _assertKnown(parameters, allowed, options) {
    if (options.allowUnknownParameters === true || this.limits.allowUnknownParameters) return;
    for (const name of Object.keys(parameters)) {
      if (!allowed.has(name)) throw hashError('DecodeError', `Unknown PHC parameter: ${name}`);
    }
  }
}

function parseParameterString(value) {
  if (typeof value !== 'string' || value.length === 0) throw hashError('DecodeError', 'PHC parameters are required');
  const output = Object.create(null);
  for (const component of value.split(',')) {
    const separator = component.indexOf('=');
    if (separator <= 0 || separator === component.length - 1) throw hashError('DecodeError', 'Malformed PHC parameter');
    const name = component.slice(0, separator);
    const parameter = component.slice(separator + 1);
    if (!PARAM_NAME.test(name)) throw hashError('DecodeError', `Invalid PHC parameter name: ${name}`);
    if (!PARAM_VALUE.test(parameter)) throw hashError('DecodeError', `Invalid PHC parameter value for ${name}`);
    if (Object.prototype.hasOwnProperty.call(output, name)) throw hashError('DecodeError', `Duplicate PHC parameter: ${name}`);
    output[name] = parameter;
  }
  return output;
}

function integerParam(parameters, name) {
  if (!Object.prototype.hasOwnProperty.call(parameters, name)) throw hashError('DecodeError', `Missing PHC parameter: ${name}`);
  const value = parameters[name];
  if (!DECIMAL.test(value)) throw hashError('DecodeError', `PHC parameter ${name} must be an unsigned decimal integer`);
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw hashError('DecodeError', `PHC parameter ${name} is outside the safe integer range`);
  return number;
}

function safeInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) throw hashError('PolicyViolationError', `${name} must be a non-negative safe integer`);
  return value;
}

function parseMetadata(parameters) {
  const metadata = Object.create(null);
  for (const name of ['kid', 'pr', 'pm', 'nm']) {
    if (parameters[name] != null) {
      if (!SAFE_ID.test(parameters[name])) throw hashError('DecodeError', `Invalid PHC metadata ${name}`);
      metadata[name] = parameters[name];
    }
  }
  if (parameters.pv != null) metadata.pv = integerParam(parameters, 'pv');
  return metadata;
}

function appendMetadata(pieces, metadata = {}, options = {}) {
  if (options.includeMetadata === false) return;
  if (metadata.pv != null) pieces.push(`pv=${safeInteger(metadata.pv, 'metadata.pv')}`);
  for (const name of ['pr', 'pm', 'nm', 'kid']) {
    if (metadata[name] == null) continue;
    const value = String(metadata[name]);
    if (!SAFE_ID.test(value)) throw hashError('PolicyViolationError', `Invalid PHC metadata ${name}`);
    pieces.push(`${name}=${value}`);
  }
}

export default PhcCodec;
