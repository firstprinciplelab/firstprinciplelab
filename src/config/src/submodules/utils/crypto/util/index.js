'use strict';
import crypto from "crypto";
import { makeError, WeakParamError } from "../errors/index.js";

// moved import for crypto// moved import for { makeError, WeakParamError }

function randomBytesSafe(len) {
  return new Promise((resolve, reject) => {
    if (typeof len !== 'number' || len <= 0) {
      reject(new WeakParamError('randomBytesSafe: length must be positive number'));
      return;
    }
    crypto.randomBytes(len, (err, buf) => {
      if (err) { reject(err); return; }
      resolve(buf);
    });
  });
}

function randomNonce96() {
  // 96-bit (12-byte) nonce for AES-GCM
  return randomBytesSafe(12);
}

function randomId(len) {
  // url-safe id of requested length (approximate, by oversampling)
  const bytes = Math.ceil((len * 3) / 4) + 2;
  return randomBytesSafe(bytes).then((buf) => b64url.encode(buf).slice(0, len));
}

const b64url = {
  encode(buf) {
    const s = (Buffer.isBuffer(buf) === true ? buf : Buffer.from(buf)).toString('base64');
    return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  },
  decode(str) {
    if (typeof str !== 'string') { throw makeError('WeakParamError', 'b64url.decode: input must be string'); }
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const s = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    return Buffer.from(s, 'base64');
  }
};

const hex = {
  encode(buf) {
    return (Buffer.isBuffer(buf) === true ? buf : Buffer.from(buf)).toString('hex');
  },
  decode(str) {
    if (typeof str !== 'string') { throw makeError('WeakParamError', 'hex.decode: input must be string'); }
    return Buffer.from(str, 'hex');
  }
};

// constant-time equal with length normalization
function ctEqual(a, b) {
  const A = Buffer.isBuffer(a) ? a : Buffer.from(a || '');
  const B = Buffer.isBuffer(b) ? b : Buffer.from(b || '');
  if (A.length === B.length) {
    return crypto.timingSafeEqual(A, B);
  }
  // normalize to fixed length using hash (hides length)
  const ha = crypto.createHash('sha256').update(A).digest();
  const hb = crypto.createHash('sha256').update(B).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// RFC 8785 (JCS) inspired deterministic JSON stringify
function stableStringify(value) {
  return _stringify(value);

  function _stringify(v) {
    if (v === null) { return 'null'; }
    const t = typeof v;
    if (t === 'number') {
      if (Number.isFinite(v) === false) { throw new WeakParamError('stableStringify: non-finite number'); }
      // JSON number canonical form
      return JSON.stringify(v);
    }
    if (t === 'boolean') { return v === true ? 'true' : 'false'; }
    if (t === 'string') { return JSON.stringify(v); }
    if (t === 'bigint') { throw new WeakParamError('stableStringify: bigint not supported'); }
    if (t === 'undefined' || t === 'function' || t === 'symbol') {
      return undefined; // omit
    }
    if (Array.isArray(v) === true) {
      const parts = [];
      for (let i = 0; i < v.length; i++) {
        const sv = _stringify(v[i]);
        parts.push(sv === undefined ? 'null' : sv);
      }
      return '[' + parts.join(',') + ']';
    }
    // objects
    // allow custom toJSON
    if (v && typeof v.toJSON === 'function') {
      return _stringify(v.toJSON());
    }
    const keys = Object.keys(v).sort();
    const out = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const sv = _stringify(v[k]);
      if (sv === undefined) { continue; }
      out.push(JSON.stringify(k) + ':' + sv);
    }
    return '{' + out.join(',') + '}';
  }
}

function withAbortDeadline(signal, deadlineMs) {
  let timer = null;
  if (deadlineMs && typeof deadlineMs === 'number' && deadlineMs > 0) {
    let onAbort = null;
    const p = new Promise((_, reject) => {
      timer = setTimeout(() => {
        if (signal && typeof signal.removeEventListener === 'function' && typeof onAbort === 'function') {
          signal.removeEventListener('abort', onAbort);
        }
        reject(makeError('TimeoutError', 'Operation timed out', { deadlineMs }));
      }, deadlineMs);
      if (signal && typeof signal.addEventListener === 'function') {
        onAbort = () => {
          clearTimeout(timer);
          reject(makeError('TimeoutError', 'Operation aborted by signal'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });
    return { promise: p, clear: () => { if (timer) { clearTimeout(timer); } } };
  }
  if (signal && typeof signal.aborted === 'boolean' && signal.aborted === true) {
    return { promise: Promise.reject(makeError('TimeoutError', 'Operation aborted by signal')), clear: () => {} };
  }
  return { promise: null, clear: () => {} };
}

// increment a 96-bit nonce by a 32-bit counter (wrap-around)
function incrementIv96(iv, counter) {
  if (Buffer.isBuffer(iv) === false || iv.length !== 12) {
    throw new WeakParamError('incrementIv96: iv must be 12-byte Buffer');
  }
  const out = Buffer.from(iv);
  let carry = counter >>> 0;
  for (let i = 11; i >= 0; i--) {
    const sum = out[i] + (carry & 0xff);
    out[i] = sum & 0xff;
    carry = (sum >>> 8);
    if (carry === 0) { break; }
  }
  return out;
}

export default {
  randomBytesSafe, randomId, randomNonce96,
  b64url, hex, ctEqual, stableStringify,
  withAbortDeadline, incrementIv96
};


