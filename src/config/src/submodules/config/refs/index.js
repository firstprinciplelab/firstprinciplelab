'use strict';

// src/submodules/config/refs/index.js

const RE = /\$\{([^}]+)\}/g;

function expandRefs(input, getter, opts) {
  const maxRefs = (opts && typeof opts.maxRefs === 'number') ? opts.maxRefs : 1000;
  let count = 0;

  function expandValue(value, stack) {
    if (typeof value === 'string' && value.indexOf('${') !== -1) {
      return value.replace(RE, function (_m, key) {
        if (count >= maxRefs) { throw new Error('maxRefs exceeded'); }
        if (stack.indexOf(key) !== -1) { throw new Error('reference cycle: ' + stack.concat([key]).join(' -> ')); }
        count += 1;
        const v = getter(key);
        return (v === undefined || v === null) ? '' : String(v);
      });
    }
    if (Array.isArray(value)) {
      const arr = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        arr[i] = expandValue(value[i], stack);
      }
      return arr;
    }
    if (value !== null && typeof value === 'object') {
      const out = {};
      const keys = Object.keys(value);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') { continue; }
        out[k] = expandValue(value[k], stack.concat([k]));
      }
      return out;
    }
    return value;
  }

  return expandValue(input, []);
}

export default { expandRefs };
export  { expandRefs };


