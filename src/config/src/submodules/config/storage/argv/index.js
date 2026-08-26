'use strict';

// src/submodules/config/storage/argv/index.js

// Minimal argv parser: supports --a.b=1, --a.b 1, --no-flag, -k v
function parseArgv(argv) {
  const out = {};
  if (!Array.isArray(argv)) { return out; }

  function setPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length; i += 1) {
      const key = parts[i];
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') { return; }
      if (i === parts.length - 1) {
        cur[key] = value;
      } else {
        if (cur[key] === undefined || cur[key] === null || typeof cur[key] !== 'object') {
          cur[key] = {};
        }
        cur = cur[key];
      }
    }
  }

  for (let i = 0; i < argv.length; i += 1) {
    let arg = argv[i];
    if (typeof arg !== 'string') { continue; }
    if (arg === '--') { break; }
    if (arg.startsWith('--no-')) {
      const key = arg.slice(5).replace(/_/g, '.');
      if (key) { setPath(out, key, false); }
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > -1) {
        const key = arg.slice(2, eq).replace(/_/g, '.');
        const val = arg.slice(eq + 1);
        setPath(out, key, parseVal(val));
      } else {
        const key = arg.slice(2).replace(/_/g, '.');
        const next = argv[i + 1];
        if (next === undefined || (typeof next === 'string' && next.startsWith('-'))) {
          setPath(out, key, true);
        } else {
          setPath(out, key, parseVal(next));
          i += 1;
        }
      }
      continue;
    }
    if (arg.startsWith('-') && arg.length > 1) {
      const key = arg.slice(1);
      const next = argv[i + 1];
      if (next === undefined || (typeof next === 'string' && next.startsWith('-'))) {
        setPath(out, key, true);
      } else {
        setPath(out, key, parseVal(next));
        i += 1;
      }
    }
  }

  return out;
}

function parseVal(v) {
  if (v === 'true') { return true; }
  if (v === 'false') { return false; }
  const n = Number(v);
  if (Number.isNaN(n) === false && v.trim() !== '') { return n; }
  return v;
}

export default { parseArgv };
export  { parseArgv };


