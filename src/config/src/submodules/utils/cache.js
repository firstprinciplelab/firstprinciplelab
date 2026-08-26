'use strict';
import { err } from "./errors.js";

// moved import for { err }

// Doubly-linked list node
function Node(key, value, expires) {
  this.key = key;
  this.value = value;
  this.expires = expires; // ms epoch or 0 for no ttl
  this.prev = null;
  this.next = null;
}

function createLRU(opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const max = Number.isInteger(options.max) && options.max > 0 ? options.max : 256;
  const ttlMs = Number.isInteger(options.ttlMs) && options.ttlMs > 0 ? options.ttlMs : 0;

  const map = new Map();
  let head = null; // most recent
  let tail = null; // least recent
  let size = 0;

  function _unlink(n) {
    if (n.prev) n.prev.next = n.next;
    if (n.next) n.next.prev = n.prev;
    if (head === n) head = n.next;
    if (tail === n) tail = n.prev;
    n.prev = n.next = null;
  }

  function _use(n) {
    if (head === n) return;
    _unlink(n);
    n.next = head;
    if (head) head.prev = n;
    head = n;
    if (!tail) tail = n;
  }

  function _pruneExpired() {
    if (ttlMs === 0) return;
    const now = Date.now();
    // Start from tail (oldest)
    let n = tail;
    while (n) {
      const prev = n.prev;
      if (n.expires !== 0 && n.expires <= now) {
        map.delete(n.key);
        _unlink(n);
        size -= 1;
      } else {
        // since we are in LRU order, older not expired -> newer aren't expired either
        break;
      }
      n = prev;
    }
  }

  function get(key) {
    const n = map.get(key);
    if (!n) return undefined;
    if (n.expires !== 0 && n.expires <= Date.now()) {
      // expired
      del(key);
      return undefined;
    }
    _use(n);
    return n.value;
  }

  function set(key, value) {
    let n = map.get(key);
    const exp = ttlMs > 0 ? (Date.now() + ttlMs) : 0;
    if (n) {
      n.value = value;
      n.expires = exp;
      _use(n);
      return true;
    }
    n = new Node(key, value, exp);
    map.set(key, n);
    if (head) { n.next = head; head.prev = n; head = n; }
    else { head = tail = n; }
    size += 1;
    if (size > max) {
      // evict LRU
      if (tail) {
        map.delete(tail.key);
        const prev = tail.prev;
        if (prev) prev.next = null;
        tail = prev;
        if (!tail) head = null;
        size -= 1;
      }
    }
    return true;
  }

  function has(key) {
    return get(key) !== undefined;
  }

  function del(key) {
    const n = map.get(key);
    if (!n) return false;
    map.delete(key);
    _unlink(n);
    size -= 1;
    return true;
  }

  function clear() {
    map.clear(); head = tail = null; size = 0;
  }

  function keys() {
    const out = [];
    let n = head;
    while (n) { out.push(n.key); n = n.next; }
    return out;
  }

  function _size() {
    _pruneExpired();
    return size;
  }

  return { get, set, has, delete: del, clear, keys, size: _size };
}

function memoize(fn, opts) {
  if (typeof fn !== 'function') throw err('ERR_MEMO_TYPE', 'memoize expects a function');
  const options = opts && typeof opts === 'object' ? opts : {};
  const keyFn = typeof options.keyFn === 'function' ? options.keyFn : function defaultKeyFn() {
    // Fast stringify for common cases
    try { return JSON.stringify(arguments); } catch (_) { return String(arguments[0]); }
  };
  const cache = createLRU({ max: options.max || 256, ttlMs: options.ttlMs || 0 });

  function memoized() {
    const key = keyFn.apply(null, arguments);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const res = fn.apply(this, arguments);
    cache.set(key, res);
    return res;
  }
  memoized.cache = cache;
  return memoized;
}

export default { createLRU, memoize };
export  { createLRU, memoize };


