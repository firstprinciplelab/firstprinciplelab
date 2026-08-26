'use strict';

// src/submodules/config/pipeline/index.js

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && (Array.isArray(v) === false);
}

function deepClone(v) {
  if (Array.isArray(v)) {
    const a = new Array(v.length);
    for (let i = 0; i < v.length; i += 1) { a[i] = deepClone(v[i]); }
    return a;
  }
  if (isPlainObject(v)) {
    const o = {};
    const keys = Object.keys(v);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') { continue; }
      o[k] = deepClone(v[k]);
    }
    return o;
  }
  return v;
}

function deepSet(obj, path, value) {
  const parts = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i += 1) {
    const key = parts[i];
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') { return; }
    if (i === parts.length - 1) {
      cur[key] = value;
    } else {
      if (cur[key] === undefined || cur[key] === null || typeof cur[key] !== 'object') { cur[key] = {}; }
      cur = cur[key];
    }
  }
}


// Safe deep delete (guards against prototype pollution)
function deepDelete(obj, path) {
  const parts = String(path || '').split('.');
  if (parts.length === 0) { return; }
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') { return; }
    const next = (cur && typeof cur === 'object') ? cur[key] : undefined;
    if (next === undefined || next === null || typeof next !== 'object') { return; }
    cur = next;
  }
  const last = parts[parts.length - 1];
  if (last === '__proto__' || last === 'constructor' || last === 'prototype') { return; }
  if (cur && typeof cur === 'object') {
    try { delete cur[last]; } catch (_e) { /* ignore */ }
  }
}


function deepMerge(target, source, opts) {
  const maxDepth = (opts && typeof opts.maxDepth === 'number') ? opts.maxDepth : 64;
  function mergeInto(t, s, depth) {
    if (depth > maxDepth) { return t; }
    if (Array.isArray(s)) {
      return s.slice();
    }
    if (isPlainObject(s) === false) { return deepClone(s); }
    if (isPlainObject(t) === false) { t = {}; }
    const keys = Object.keys(s);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') { continue; }
      const sv = s[k];
      const tv = t[k];
      if (isPlainObject(sv)) {
        t[k] = mergeInto(isPlainObject(tv) ? tv : {}, sv, depth + 1);
      } else if (Array.isArray(sv)) {
        t[k] = sv.slice();
      } else {
        t[k] = sv;
      }
    }
    return t;
  }
  return mergeInto(target, source, 0);
}

function compileResolver(path) {
  const parts = String(path).split('.');
  const len = parts.length;
  return function (root) {
    let cur = root;
    for (let i = 0; i < len; i += 1) {
      const key = parts[i];
      if (cur === null || cur === undefined) { return undefined; }
      const next = cur[key];
      cur = next;
    }
    return cur;
  };
}

export default {
  deepClone,
  deepSet,
  deepMerge,
  deepDelete,
  compileResolver
};
export  {
  deepClone,
  deepSet,
  deepMerge,
  deepDelete,
  compileResolver
};



