'use strict';
import { err } from "./errors.js";

// moved import for { err }

function toInt(v, base) {
  const n = (typeof v === 'number') ? v : parseInt(String(v).trim(), Number.isInteger(base) ? base : 10);
  if (Number.isFinite(n) === false) throw err('ERR_COERCE_INT', 'Invalid integer', { v });
  return n;
}

function toFloat(v) {
  const n = (typeof v === 'number') ? v : parseFloat(String(v).trim());
  if (Number.isFinite(n) === false) throw err('ERR_COERCE_FLOAT', 'Invalid float', { v });
  return n;
}

function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === 0) return v === 1;
  const s = String(v).trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === 'on' || s === '1') return true;
  if (s === 'false' || s === 'no' || s === 'off' || s === '0') return false;
  throw err('ERR_COERCE_BOOL', 'Invalid boolean', { v });
}

function toPort(v) {
  const n = toInt(v, 10);
  if (n >= 0 && n <= 65535) return n;
  throw err('ERR_PORT_RANGE', 'Port out of range 0-65535', { v });
}

function toURL(v) {
  try {
    return new URL(String(v));
  } catch (e) {
    throw err('ERR_COERCE_URL', 'Invalid URL', { v, message: e.message });
  }
}

function toDuration(v) {
  const s = String(v).trim().toLowerCase();
  const m = /^(-?\d+(\.\d+)?)(ms|s|m|h|d)?$/.exec(s);
  if (!m) throw err('ERR_COERCE_DURATION', 'Invalid duration', { v });
  const num = parseFloat(m[1]);
  const unit = m[3] || 'ms';
  const mult = unit === 'ms' ? 1
    : unit === 's' ? 1000
    : unit === 'm' ? 60 * 1000
    : unit === 'h' ? 60 * 60 * 1000
    : 24 * 60 * 60 * 1000;
  return num * mult;
}

function toBytes(v) {
  const s = String(v).trim();
  const m = /^(-?\d+(\.\d+)?)(B|KB|MB|GB|TB|PB|KiB|MiB|GiB|TiB|PiB)?$/i.exec(s);
  if (!m) throw err('ERR_COERCE_BYTES', 'Invalid bytes', { v });
  const num = parseFloat(m[1]);
  const unit = (m[3] || 'B').toUpperCase();
  const base = (unit.endsWith('IB') ? 1024 : 1000);
  const pow = unit === 'B' ? 0
    : /KIB|KB/.test(unit) ? 1
    : /MIB|MB/.test(unit) ? 2
    : /GIB|GB/.test(unit) ? 3
    : /TIB|TB/.test(unit) ? 4
    : 5;
  return num * Math.pow(base, pow);
}

function isPlainObject(x) {
  if (x === null || typeof x !== 'object') return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

function isNonEmptyString(x) {
  return (typeof x === 'string') && x.trim().length > 0;
}

function assertKeySafe(k) {
  if (typeof k !== 'string') throw err('ERR_KEY_TYPE', 'Key must be a string');
  if (/[\u0000-\u001F\u007F]/.test(k) === true) throw err('ERR_KEY_CTRL', 'Key contains control characters', { k: '<redacted>' });
  if (/^[A-Za-z0-9_.-]+$/.test(k) === false) throw err('ERR_KEY_ASCII', 'Key contains invalid characters', { k: '<redacted>' });
  return true;
}

export default {
  toInt, toFloat, toBool, toPort, toURL, toDuration, toBytes,
  isPlainObject, isNonEmptyString, assertKeySafe
};


export  {
  toInt, toFloat, toBool, toPort, toURL, toDuration, toBytes,
  isPlainObject, isNonEmptyString, assertKeySafe
};



