'use strict';

// src/http/routing/Trie.js

import { Node, NODE_TYPES } from './Node.js';

const SLASH = 47; // '/'
const COLON = 58; // ':'
const STAR = 42;  // '*'

// FNV-1a 32-bit
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

// Upgrade static children storage to hash-map when fan-out exceeds this.
// (Below this, linear scan tends to win on V8.)
const HASH_UPGRADE_THRESHOLD = 16;

function hashSegment(str) {
  let h = FNV_OFFSET;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h >>> 0;
}

function staticMapPut(sm, hash, child) {
  const cur = sm.get(hash);
  if (!cur) {
    sm.set(hash, child);
    return;
  }
  if (Array.isArray(cur)) {
    cur.push(child);
    return;
  }
  sm.set(hash, [cur, child]);
}

function ensureStaticChild(node, segment) {
  const sm = node.sm;
  if (sm) {
    const h = hashSegment(segment);
    let bucket = sm.get(h);

    if (!bucket) {
      const child = new Node(NODE_TYPES.STATIC, segment);
      child.h = h;
      sm.set(h, child);
      return child;
    }

    if (!Array.isArray(bucket)) {
      if (bucket.segment === segment) return bucket;
      const child = new Node(NODE_TYPES.STATIC, segment);
      child.h = h;
      sm.set(h, [bucket, child]);
      return child;
    }

    for (let i = 0; i < bucket.length; i++) {
      const c = bucket[i];
      if (c.segment === segment) return c;
    }

    const child = new Node(NODE_TYPES.STATIC, segment);
    child.h = h;
    bucket.push(child);
    return child;
  }

  // small array
  let arr = node.s;
  if (!arr) {
    const child = new Node(NODE_TYPES.STATIC, segment);
    child.h = hashSegment(segment);
    node.s = [child];
    return child;
  }

  for (let i = 0; i < arr.length; i++) {
    const c = arr[i];
    if (c.segment === segment) return c;
  }

  const child = new Node(NODE_TYPES.STATIC, segment);
  child.h = hashSegment(segment);
  arr.push(child);

  if (arr.length > HASH_UPGRADE_THRESHOLD) {
    const map = new Map();
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i];
      staticMapPut(map, c.h, c);
    }
    node.sm = map;
    node.s = null;
  }

  return child;
}

/**
 * Ultra-fast routing trie.
 *
 * Hot path characteristics:
 * - O(1) exact static route match (staticRoutes dictionary)
 * - Dynamic match does **not** allocate substrings for static segments
 * - Params are materialized (object + slicing) only after a handler is confirmed
 */
export class Trie {
  constructor() {
    this.root = new Node(NODE_TYPES.STATIC, '');

    // Null-prototype dict for fastest exact matches.
    this.staticRoutes = Object.create(null);

    // Scratch (reused): [name,start,end,name,start,end,...]
    this._tmp = [];
  }

  insert(path, handler) {
    if (!path) path = '/';
    if (path.charCodeAt(0) !== SLASH) path = '/' + path;

    // Pure static route -> O(1)
    if (path.indexOf(':') === -1 && path.indexOf('*') === -1) {
      this.staticRoutes[path] = handler;
      return;
    }

    let node = this.root;

    // Scan segments: "/api/users/:id" -> "api", "users", ":id"
    for (let i = 1, start = 1; i <= path.length; i++) {
      const ch = (i === path.length) ? SLASH : path.charCodeAt(i);
      if (ch !== SLASH) continue;

      const segLen = i - start;
      const segStart = start;
      start = i + 1;

      if (segLen === 0) continue; // skip double slashes

      const segment = path.slice(segStart, i);
      const first = segment.charCodeAt(0);

      // Param
      if (first === COLON) {
        if (!node.paramChild) {
          const p = new Node(NODE_TYPES.PARAM, ':');
          p.paramName = segment.slice(1);
          node.paramChild = p;
        }
        node = node.paramChild;
        continue;
      }

      // Wildcard: "*" or "*path"
      if (first === STAR) {
        if (!node.wildcardChild) {
          const w = new Node(NODE_TYPES.WILDCARD, '*');
          w.paramName = segment.length > 1 ? segment.slice(1) : '*';
          node.wildcardChild = w;
        }
        node = node.wildcardChild;
        break; // wildcard consumes remainder
      }

      // Static segment
      node = ensureStaticChild(node, segment);
    }

    node.handler = handler;
  }

  /**
   * Allocation-free search when `out` is provided.
   * @param {string} path
   * @param {{ handler: any, params: any } | null} [out]
   * @returns {{ handler: any, params: any } | null}
   */
  search(path, out = null) {
    if (!path) path = '/';
    if (path.charCodeAt(0) !== SLASH) path = '/' + path;

    // Important: clear reusable output for "miss" safety
    if (out) {
      out.handler = null;
      out.params = null;
    }

    // O(1) static exact match
    const staticHandler = this.staticRoutes[path];
    if (staticHandler) {
      if (out) {
        out.handler = staticHandler;
        return out;
      }
      return { handler: staticHandler, params: null };
    }

    let node = this.root;

    // scratch (triples): [name,start,end]
    const tmp = this._tmp;
    let tmpLen = 0;

    // wildcard capture (at most one)
    let wildStart = -1;
    let wildName = '*';

    const plen = path.length;
    let start = 1;

    // Lazy hashing per segment: only if current node uses hash-map.
    let useHash = !!node.sm;
    let hash = FNV_OFFSET;

    for (let i = 1; i <= plen; i++) {
      const ch = (i === plen) ? SLASH : path.charCodeAt(i);

      if (ch !== SLASH) {
        if (useHash) {
          hash ^= ch;
          hash = Math.imul(hash, FNV_PRIME);
        }
        continue;
      }

      const segLen = i - start;
      if (segLen !== 0) {
        let child = null;

        // 1) static (no substring allocation)
        const sm = node.sm;
        if (sm) {
          const bucket = sm.get(hash >>> 0);
          if (bucket) {
            const firstCode = path.charCodeAt(start);

            if (!Array.isArray(bucket)) {
              if (bucket.len === segLen && bucket.fc === firstCode && path.startsWith(bucket.segment, start)) {
                child = bucket;
              }
            } else {
              for (let bi = 0; bi < bucket.length; bi++) {
                const c = bucket[bi];
                if (c.len === segLen && c.fc === firstCode && path.startsWith(c.segment, start)) {
                  child = c;
                  break;
                }
              }
            }
          }
        } else {
          const arr = node.s;
          if (arr) {
            const firstCode = path.charCodeAt(start);
            for (let ai = 0; ai < arr.length; ai++) {
              const c = arr[ai];
              if (c.len === segLen && c.fc === firstCode && path.startsWith(c.segment, start)) {
                child = c;
                break;
              }
            }
          }
        }

        if (child) {
          node = child;
        } else if (node.paramChild) {
          // 2) param (materialize only on final success)
          const p = node.paramChild;
          tmp[tmpLen++] = p.paramName;
          tmp[tmpLen++] = start;
          tmp[tmpLen++] = i;
          node = p;
        } else if (node.wildcardChild) {
          // 3) wildcard
          const w = node.wildcardChild;
          wildStart = start;
          wildName = w.paramName || '*';
          node = w;
          break;
        } else {
          return null;
        }
      }

      // Next segment
      start = i + 1;
      useHash = !!node.sm;
      hash = FNV_OFFSET;
    }

    if (!node || !node.handler) return null;

    // Materialize params only after handler confirmed.
    let params = null;
    if (tmpLen !== 0 || wildStart !== -1) {
      params = Object.create(null);

      // Prefer Router's stored param list if available.
      const names = (node.handler && Array.isArray(node.handler._paramNames)) ? node.handler._paramNames : null;

      if (tmpLen !== 0) {
        let idx = 0;
        for (let i = 0; i < tmpLen; i += 3) {
          const key = (names && idx < names.length && names[idx]) || tmp[i] || String(idx);
          params[key] = path.slice(tmp[i + 1], tmp[i + 2]);
          idx++;
        }
      }

      if (wildStart !== -1) {
        params[wildName] = path.slice(wildStart);
      }
    }

    if (out) {
      out.handler = node.handler;
      out.params = params;
      return out;
    }

    return { handler: node.handler, params };
  }
}


