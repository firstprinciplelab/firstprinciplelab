'use strict';
import * as __ns__dotpath_js from "./dotpath.js";
import { compilePath } from "./dotpath.js";

const setPath = __ns__dotpath_js.set;

function diff(oldObj, newObj, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const mode = options.mode || 'keys'; // 'keys' | 'full'

  const a = (oldObj && typeof oldObj === 'object') ? oldObj : {};
  const b = (newObj && typeof newObj === 'object') ? newObj : {};
  const aKeys = new Set(Object.keys(a));
  const bKeys = new Set(Object.keys(b));

  const added = [];
  const removed = [];
  const changed = [];

  bKeys.forEach((k) => { if (aKeys.has(k) === false) added.push(k); });
  aKeys.forEach((k) => { if (bKeys.has(k) === false) removed.push(k); });

  bKeys.forEach((k) => {
    if (aKeys.has(k) === true) {
      const av = a[k]; const bv = b[k];
      const same = (av === bv) || (JSON.stringify(av) === JSON.stringify(bv)); // shallow/deep-ish
      if (same === false) {
        if (mode === 'full') changed.push({ path: k, before: av, after: bv });
        else changed.push(k);
      }
    }
  });

  return { added, removed, changed };
}

// Shallow path-wise patch: array of { path, value } (value === undefined => delete)
function patch(obj, changes) {
  const base = (obj && typeof obj === 'object') ? obj : {};
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (Array.isArray(changes) === false) return out;
  for (let i = 0; i < changes.length; i += 1) {
    const c = changes[i];
    if (!c || typeof c.path !== 'string') continue;
    if (c.value === undefined) {
      // delete path (shallow only)
      const idx = c.path.lastIndexOf('.');
      if (idx === -1) { delete out[c.path]; continue; }
      const parentPath = c.path.slice(0, idx);
      const leaf = c.path.slice(idx + 1);
      const parent = compilePath(parentPath)(out);
      if (parent && typeof parent === 'object') delete parent[leaf];
      continue;
    }
    setPath(out, c.path, c.value);
  }
  return out;
}

export default { diff, patch };
export  { diff, patch };


