'use strict';
import { err } from "./errors.js";

// moved import for { err }

// Lightweight, single-pass JSONC stripper (// and /* */ outside strings)
function stripJSONC(src) {
  if (typeof src !== 'string') throw err('ERR_JSONC_TYPE', 'stripJSONC expects a string');
  let out = '';
  let inStr = false;
  let strQuote = '';
  let escaped = false;
  let inLine = false;
  let inBlock = false;

  for (let i = 0; i < src.length; i += 1) {
    const c = src.charCodeAt(i);
    const ch = src[i];

    if (inLine === true) {
      if (ch === '\n') { inLine = false; out += '\n'; }
      continue;
    }
    if (inBlock === true) {
      if (ch === '*' && src[i + 1] === '/') { inBlock = false; i += 1; }
      continue;
    }

    if (inStr === true) {
      out += ch;
      if (escaped === true) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === strQuote) { inStr = false; strQuote = ''; }
      continue;
    }

    if (ch === '"' || ch === '\'') {
      inStr = true; strQuote = ch; out += ch; continue;
    }

    if (ch === '/' && src[i + 1] === '/') { inLine = true; i += 1; continue; }
    if (ch === '/' && src[i + 1] === '*') { inBlock = true; i += 1; continue; }

    out += ch;
  }
  return out;
}

// Stable stringify with deterministic key order (no cycles)
function stringifyStable(value) {
  const seen = new WeakSet();
  const encoder = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v) === true) throw err('ERR_STABLE_CYCLE', 'Cannot stringify cyclic structures');
    seen.add(v);
    if (Array.isArray(v) === true) {
      return v.map(encoder);
    }
    const keys = Object.keys(v).sort();
    const o = {};
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      o[k] = encoder(v[k]);
    }
    return o;
  };
  return JSON.stringify(encoder(value));
}

function _locateFromPosition(src, pos) {
  let line = 1; let col = 1;
  for (let i = 0; i < src.length && i < pos; i += 1) {
    const ch = src[i];
    if (ch === '\n') { line += 1; col = 1; }
    else { col += 1; }
  }
  return { line, col };
}

function parseJSON(src, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const jsonc = options.jsonc === true;
  const input = jsonc === true ? stripJSONC(src) : src;
  try {
    return JSON.parse(input);
  } catch (e) {
    const m = /position (\d+)/.exec(String(e.message));
    const pos = m ? parseInt(m[1], 10) : 0;
    const { line, col } = _locateFromPosition(input, Number.isFinite(pos) ? pos : 0);
    const error = err('ERR_JSON_PARSE', `JSON parse error at ${line}:${col}`, { line, col, original: e.message });
    throw error;
  }
}

export default { stripJSONC, parseJSON, stringifyStable };
export  { stripJSONC, parseJSON, stringifyStable };


