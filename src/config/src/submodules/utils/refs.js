'use strict';
import { err } from "./errors.js";

// moved import for { err }

function expandRefs(value, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const getRef = typeof options.getRef === 'function' ? options.getRef : () => undefined;
  const markerStart = '${';
  const markerEnd = '}';
  const cycleGuard = options.cycleGuard !== false;
  const maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 16;

  const seenKeys = new Set();

  function _expand(val, depth) {
    if (depth > maxDepth) throw err('ERR_REF_DEPTH', 'Max reference expansion depth exceeded', { maxDepth });

    if (typeof val === 'string') {
      let s = val;
      let out = '';
      let i = 0;
      let replaced = false;
      while (i < s.length) {
        const start = s.indexOf(markerStart, i);
        if (start === -1) { out += s.slice(i); break; }
        out += s.slice(i, start);
        const end = _findEnd(s, start + markerStart.length);
        if (end === -1) { out += s.slice(start); break; }
        const key = s.slice(start + markerStart.length, end);
        if (cycleGuard === true) {
          if (seenKeys.has(key) === true) throw err('ERR_REF_CYCLE', 'Cyclic reference detected', { key });
          seenKeys.add(key);
        }
        const refVal = getRef(key);
        if (cycleGuard === true) seenKeys.delete(key);
        if (refVal === undefined) {
          // leave as-is
          out += s.slice(start, end + markerEnd.length);
        } else {
          replaced = true;
          if (start === 0 && end + markerEnd.length === s.length && typeof refVal !== 'string') {
            // Whole string is a single reference to non-string -> return that value directly
            return _expand(refVal, depth + 1);
          }
          out += String(refVal);
        }
        i = end + markerEnd.length;
      }
      return replaced === true ? _expand(out, depth + 1) : out;
    }

    if (Array.isArray(val) === true) {
      const arr = new Array(val.length);
      for (let i = 0; i < val.length; i += 1) arr[i] = _expand(val[i], depth + 1);
      return arr;
    }

    if (val && typeof val === 'object') {
      const o = {};
      const keys = Object.keys(val);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        o[k] = _expand(val[k], depth + 1);
      }
      return o;
    }

    return val;
  }

  function _findEnd(s, from) {
    let depth = 1;
    for (let i = from; i < s.length; i += 1) {
      if (s[i] === '{') depth += 1;
      else if (s[i] === '}') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  return _expand(value, 0);
}

function lazy(fn) {
  if (typeof fn !== 'function') throw err('ERR_LAZY_TYPE', 'lazy expects a function');
  let has = false;
  let val;
  const f = function () {
    if (has === false) { val = fn(); has = true; }
    return val;
  };
  f.invalidate = function () { has = false; val = undefined; };
  return f;
}

export default { expandRefs, lazy };
export { expandRefs, lazy };


