'use strict';

// src/submodules/config/storage/env/index.js

// Maps env vars into dot paths. Strategy:
// 1) RAWNODE__A__B=1 -> a.b = 1
// 2) a.b=1 (with dots) -> a.b = 1
// 3) FALLBACK: if prefix option specified, only use those; otherwise ignore ALLCAPS noise.
function readEnv(processEnv, opts) {
  const out = {};
  const prefix = (opts && typeof opts.prefix === 'string') ? opts.prefix : null;

  function setPath(path, value) {
    const parts = path.split('.');
    let cur = out;
    for (let i = 0; i < parts.length; i += 1) {
      const k = parts[i];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') { return; }
      if (i === parts.length - 1) {
        cur[k] = value;
      } else {
        if (cur[k] === undefined || cur[k] === null || typeof cur[k] !== 'object') {
          cur[k] = {};
        }
        cur = cur[k];
      }
    }
  }

  const keys = Object.keys(processEnv || {});
  for (let i = 0; i < keys.length; i += 1) {
    const rawKey = keys[i];
    const value = processEnv[rawKey];
    if (prefix !== null) {
      if (rawKey.startsWith(prefix)) {
        const sliced = rawKey.slice(prefix.length);
        const dotted = sliced.replace(/^_+/, '').replace(/__+/g, '.').replace(/_/g, '.').toLowerCase();
        if (dotted) { setPath(dotted, value); }
      }
      continue;
    }
    if (rawKey.indexOf('__') > -1 || rawKey.indexOf('.') > -1) {
      const dotted = rawKey.replace(/__+/g, '.').toLowerCase();
      setPath(dotted, value);
    }
  }

  return out;
}

export default { readEnv };
export  { readEnv };


