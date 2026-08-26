'use strict';


// src/submodules/config/diff/index.js

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && (Array.isArray(v) === false);
}

function walk(oldVal, newVal, prefix, out) {
  const oldKeys = isPlainObject(oldVal) ? Object.keys(oldVal) : [];
  const newKeys = isPlainObject(newVal) ? Object.keys(newVal) : [];
  const seen = new Set([...oldKeys, ...newKeys]);

  for (const k of seen) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') { continue; }
    const p = prefix ? (prefix + '.' + k) : k;
    const o = isPlainObject(oldVal) ? oldVal[k] : undefined;
    const n = isPlainObject(newVal) ? newVal[k] : undefined;

    if (n === undefined && o !== undefined) {
      out.push({ path: p, old: o, value: undefined, type: 'removed' });
      continue;
    }
    if (o === undefined && n !== undefined) {
      out.push({ path: p, old: undefined, value: n, type: 'added' });
      continue;
    }
    if (Array.isArray(o) && Array.isArray(n)) {
      const same = o.length === n.length && o.every((v, i) => Object.is(v, n[i]));
      if (same === false) {
        out.push({ path: p, old: o, value: n, type: 'changed' });
      }
      continue;
    }
    if (isPlainObject(o) && isPlainObject(n)) {
      walk(o, n, p, out);
      continue;
    }
    if (Object.is(o, n) === false) {
      out.push({ path: p, old: o, value: n, type: 'changed' });
    }
  }
}

function computeDiff(oldTree, newTree) {
  const out = [];
  walk(oldTree || {}, newTree || {}, '', out);
  return out;
}

export default { computeDiff };
export { computeDiff };


