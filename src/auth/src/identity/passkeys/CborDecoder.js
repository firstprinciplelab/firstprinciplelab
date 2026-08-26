'use strict';

/**
 * Small, bounded CBOR decoder for WebAuthn attestation objects and COSE keys.
 * It intentionally supports the deterministic data model used by WebAuthn and
 * rejects indefinite-length containers to keep parsing bounded and auditable.
 */
export class CborDecoder {
  constructor(options = {}) {
    this.maxDepth = Math.max(1, Number(options.maxDepth ?? 16));
    this.maxItems = Math.max(1, Number(options.maxItems ?? 4_096));
    this.maxBytes = Math.max(1, Number(options.maxBytes ?? 1024 * 1024));
  }

  decode(input) {
    const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    if (bytes.length > this.maxBytes) throw passkeyError('PASSKEY_CBOR_TOO_LARGE', `CBOR input exceeds ${this.maxBytes} bytes.`);
    const state = { bytes, offset: 0, items: 0 };
    const value = this._read(state, 0);
    if (state.offset !== bytes.length) throw passkeyError('PASSKEY_CBOR_TRAILING_BYTES', 'CBOR input contains trailing bytes.');
    return value;
  }

  decodeFirst(input, offset = 0) {
    const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    const state = { bytes, offset, items: 0 };
    const value = this._read(state, 0);
    return { value, bytesRead: state.offset - offset, offset: state.offset };
  }

  _read(state, depth) {
    if (depth > this.maxDepth) throw passkeyError('PASSKEY_CBOR_DEPTH', 'CBOR nesting limit exceeded.');
    if (++state.items > this.maxItems) throw passkeyError('PASSKEY_CBOR_ITEMS', 'CBOR item limit exceeded.');
    const first = readUInt8(state);
    const major = first >> 5;
    const additional = first & 0x1f;
    if (additional === 31) throw passkeyError('PASSKEY_CBOR_INDEFINITE', 'Indefinite-length CBOR values are not supported.');
    const length = readArgument(state, additional);

    if (major === 0) return numberValue(length);
    if (major === 1) return negativeValue(length);
    if (major === 2) return readBytes(state, length);
    if (major === 3) return readBytes(state, length).toString('utf8');
    if (major === 4) {
      const count = safeLength(length, 'array');
      const output = new Array(count);
      for (let index = 0; index < count; index++) output[index] = this._read(state, depth + 1);
      return output;
    }
    if (major === 5) {
      const count = safeLength(length, 'map');
      const output = new Map();
      for (let index = 0; index < count; index++) output.set(this._read(state, depth + 1), this._read(state, depth + 1));
      return output;
    }
    if (major === 6) return { tag: numberValue(length), value: this._read(state, depth + 1) };
    if (major === 7) return simpleValue(state, additional, length);
    throw passkeyError('PASSKEY_CBOR_MAJOR', `Unsupported CBOR major type ${major}.`);
  }
}

function readArgument(state, additional) {
  if (additional < 24) return additional;
  if (additional === 24) return readUInt8(state);
  if (additional === 25) return readUInt16(state);
  if (additional === 26) return readUInt32(state);
  if (additional === 27) return readUInt64(state);
  throw passkeyError('PASSKEY_CBOR_ARGUMENT', 'Unsupported CBOR additional information.');
}
function readUInt8(state) { ensure(state, 1); return state.bytes[state.offset++]; }
function readUInt16(state) { ensure(state, 2); const value = state.bytes.readUInt16BE(state.offset); state.offset += 2; return value; }
function readUInt32(state) { ensure(state, 4); const value = state.bytes.readUInt32BE(state.offset); state.offset += 4; return value; }
function readUInt64(state) { ensure(state, 8); const value = state.bytes.readBigUInt64BE(state.offset); state.offset += 8; return value; }
function readBytes(state, length) { const count = safeLength(length, 'byte string'); ensure(state, count); const value = Buffer.from(state.bytes.subarray(state.offset, state.offset + count)); state.offset += count; return value; }
function ensure(state, count) { if (state.offset + count > state.bytes.length) throw passkeyError('PASSKEY_CBOR_TRUNCATED', 'CBOR input is truncated.'); }
function safeLength(value, label) { const number = typeof value === 'bigint' ? Number(value) : value; if (!Number.isSafeInteger(number) || number < 0) throw passkeyError('PASSKEY_CBOR_LENGTH', `Invalid CBOR ${label} length.`); return number; }
function numberValue(value) { return typeof value === 'bigint' && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value; }
function negativeValue(value) { return typeof value === 'bigint' ? -1n - value : -1 - value; }
function simpleValue(state, additional, value) {
  if (additional === 20) return false;
  if (additional === 21) return true;
  if (additional === 22) return null;
  if (additional === 23) return undefined;
  if (additional === 25) { state.offset -= 2; return decodeFloat16(readUInt16(state)); }
  if (additional === 26) { state.offset -= 4; ensure(state, 4); const output = state.bytes.readFloatBE(state.offset); state.offset += 4; return output; }
  if (additional === 27) { state.offset -= 8; ensure(state, 8); const output = state.bytes.readDoubleBE(state.offset); state.offset += 8; return output; }
  return value;
}
function decodeFloat16(value) { const sign = (value & 0x8000) ? -1 : 1; const exponent = (value >> 10) & 0x1f; const fraction = value & 0x3ff; if (exponent === 0) return sign * 2 ** -14 * (fraction / 1024); if (exponent === 31) return fraction ? NaN : sign * Infinity; return sign * 2 ** (exponent - 15) * (1 + fraction / 1024); }
function passkeyError(code, message) { return Object.assign(new Error(message), { name: 'PasskeyVerificationError', code, status: 400 }); }
export default CborDecoder;
