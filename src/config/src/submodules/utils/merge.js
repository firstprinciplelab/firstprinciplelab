'use strict';
import { err } from "./errors.js";

// moved import for { err }

function _isPlainObject(x) {
  if (x === null || typeof x !== 'object') return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

function _dangerousKey(k) {
  return k === '__proto__' || k === 'constructor' || k === 'prototype';
}

function deepMerge(target, source, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const policy = options.policy || 'replace'; // 'replace'|'append'|'unique' (legacy overall policy)
  const arrayPolicy = options.arrays || (policy === 'append' ? 'concat' : policy === 'unique' ? 'unique' : 'replace'); // 'replace'|'concat'|'unique'
  const objectPolicy = options.objects || 'merge'; // 'merge'|'replace'

  const t = _clone(target);
  return _mergeInto(t, source, arrayPolicy, objectPolicy);
}

function _clone(v) {
  if (Array.isArray(v) === true) return v.slice();
  if (_isPlainObject(v) === true) {
    const o = {};
    const keys = Object.keys(v);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      o[k] = _clone(v[k]);
    }
    return o;
  }
  return v;
}

function _mergeInto(target, source, arrayPolicy, objectPolicy) {
  if (_isPlainObject(source) === false) return _clone(source);

  if (_isPlainObject(target) === false) {
    target = {};
  }
  const out = Array.isArray(target) === true ? target.slice() : _isPlainObject(target) === true ? target : {};

  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (_dangerousKey(k) === true) continue;
    const sv = source[k];
    const tv = out[k];

    if (Array.isArray(sv) === true) {
      if (arrayPolicy === 'replace' || Array.isArray(tv) === false) {
        out[k] = sv.slice();
      } else if (arrayPolicy === 'concat') {
        out[k] = (Array.isArray(tv) ? tv.slice() : []).concat(sv);
      } else if (arrayPolicy === 'unique') {
        const base = Array.isArray(tv) ? tv.slice() : [];
        const seen = new Set();
        const res = [];
        for (let j = 0; j < base.length; j += 1) {
          const v = base[j];
          const key = _uniqKey(v);
          if (seen.has(key) === false) { seen.add(key); res.push(v); }
        }
        for (let j = 0; j < sv.length; j += 1) {
          const v = sv[j];
          const key = _uniqKey(v);
          if (seen.has(key) === false) { seen.add(key); res.push(v); }
        }
        out[k] = res;
      } else {
        out[k] = sv.slice();
      }
      continue;
    }

    if (_isPlainObject(sv) === true) {
      if (objectPolicy === 'replace' || _isPlainObject(tv) === false) {
        out[k] = _clone(sv);
      } else {
        out[k] = _mergeInto(tv, sv, arrayPolicy, objectPolicy);
      }
      continue;
    }

    // primitives & others
    out[k] = sv;
  }

  return out;
}

function _uniqKey(v) {
  const t = typeof v;
  if (v === null || t === 'number' || t === 'string' || t === 'boolean') return `${t}:${v}`;
  // Objects/functions: fallback to reference identity
  return `ref:${Object.prototype.toString.call(v)}`;
}

export default { deepMerge };
export  { deepMerge };


