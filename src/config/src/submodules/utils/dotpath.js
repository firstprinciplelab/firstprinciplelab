'use strict';
import { err } from "./errors.js";

// moved import for { err }

// --- Parser ---
function _parsePath(p) {
  if (typeof p !== 'string') throw err('ERR_PATH_EXPR', 'Path must be a string');
  const steps = [];
  let i = 0;
  let token = '';

  const pushToken = () => {
    if (token !== '') { steps.push(token); token = ''; }
  };

  while (i < p.length) {
    const ch = p[i];
    if (ch === '.') {
      pushToken();
      i += 1;
      continue;
    }
    if (ch === '[') {
      pushToken();
      i += 1;
      if (p[i] === '"' || p[i] === '\'') {
        const quote = p[i]; i += 1;
        let str = ''; let esc = false;
        for (; i < p.length; i += 1) {
          const c = p[i];
          if (esc === true) { str += c; esc = false; continue; }
          if (c === '\\') { esc = true; continue; }
          if (c === quote) { break; }
          str += c;
        }
        if (p[i] !== quote) throw err('ERR_PATH_BRACKET', 'Unterminated quoted key in bracket');
        i += 1;
        if (p[i] !== ']') throw err('ERR_PATH_BRACKET', 'Missing closing ] after quoted key');
        steps.push(str);
        i += 1;
        continue;
      }
      // numeric index or bare key until ]
      let inner = '';
      for (; i < p.length && p[i] !== ']'; i += 1) inner += p[i];
      if (p[i] !== ']') throw err('ERR_PATH_BRACKET', 'Unterminated [ in path');
      i += 1;
      const n = inner.trim();
      if (n !== '' && /^[0-9]+$/.test(n) === true) steps.push(Number(n));
      else if (n !== '') steps.push(n);
      continue;
    }
    token += ch;
    i += 1;
  }
  pushToken();
  return steps;
}

// --- Compiler ---
const __compiled = new Map();
function compilePath(pathExpr) {
  const key = String(pathExpr);
  const hit = __compiled.get(key);
  if (hit !== undefined) return hit;

  const steps = _parsePath(key);
  // Build a fast getter with minimal allocations
  const fn = function compiledGetter(obj) {
    let cur = obj;
    for (let i = 0; i < steps.length; i += 1) {
      if (cur == null) return undefined; // handles null/undefined
      cur = cur[steps[i]];
    }
    return cur;
  };
  __compiled.set(key, fn);
  return fn;
}

function get(obj, pathExpr, fallback) {
  const v = compilePath(pathExpr)(obj);
  return (v === undefined) ? fallback : v;
}

function has(obj, pathExpr) {
  const steps = _parsePath(String(pathExpr));
  let cur = obj;
  for (let i = 0; i < steps.length; i += 1) {
    if (cur == null) return false;
    if (Object.prototype.hasOwnProperty.call(cur, steps[i]) === false) return false;
    cur = cur[steps[i]];
  }
  return true;
}

function set(obj, pathExpr, value) {
  const steps = _parsePath(String(pathExpr));
  if (steps.length === 0) return obj;
  let cur = obj;
  for (let i = 0; i < steps.length - 1; i += 1) {
    const k = steps[i];
    if (cur[k] == null || (typeof cur[k] !== 'object')) {
      const nextIsIndex = typeof steps[i + 1] === 'number';
      cur[k] = nextIsIndex === true ? [] : {};
    }
    cur = cur[k];
  }
  cur[steps[steps.length - 1]] = value;
  return obj;
}

function listKeys(obj, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 8;
  const includeArrays = options.arrays === true;

  const out = [];
  function walk(node, prefix, depth) {
    if (depth > maxDepth) return;
    if (node && typeof node === 'object') {
      if (Array.isArray(node) === true) {
        if (includeArrays === true) {
          for (let i = 0; i < node.length; i += 1) {
            const key = prefix ? `${prefix}[${i}]` : `[${i}]`;
            out.push(key);
            walk(node[i], key, depth + 1);
          }
        }
        return;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const key = prefix ? `${prefix}.${k}` : k;
        out.push(key);
        walk(node[k], key, depth + 1);
      }
    }
  }
  walk(obj, '', 0);
  return out;
}

export default { compilePath, get, set, has, listKeys };
export  { compilePath, get, set, has, listKeys };


