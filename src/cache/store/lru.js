'use strict';

/** O(1) LRU policy with a bounded recycled-node pool. */
export class LRUPolicy {
  constructor(maxSize = 1000, options = {}) {
    if (maxSize && typeof maxSize === 'object') { options = maxSize; maxSize = options.maxSize || 1000; }
    this.map = new Map();
    this.head = null;
    this.tail = null;
    this.poolMax = Math.max(0, Number(options.poolMax ?? Math.min(Math.max(100, Number(maxSize) || 1000), 16_384)) || 0);
    this.poolPrealloc = Math.min(this.poolMax, Math.max(0, Number(options.poolPrealloc ?? Math.min(100, this.poolMax)) || 0));
    this.freeStack = [];
    this._prefillPool(this.poolPrealloc);
  }

  touch(key) {
    const node = this.map.get(key);
    if (node) { this._detach(node); this._attachToHead(node); }
    else this.add(key);
  }

  add(key) {
    if (this.map.has(key)) { this.touch(key); return; }
    const node = this._acquireNode(key);
    this.map.set(key, node);
    this._attachToHead(node);
  }

  remove(key) {
    const node = this.map.get(key);
    if (!node) return false;
    this._detach(node);
    this.map.delete(key);
    this._releaseNode(node);
    return true;
  }

  evict() {
    if (!this.tail) return null;
    const key = this.tail.key;
    this.remove(key);
    return key;
  }

  clear() {
    for (const node of this.map.values()) this._releaseNode(node);
    this.map.clear();
    this.head = null;
    this.tail = null;
    this.trimPool(this.poolPrealloc);
  }

  trimPool(target = this.poolPrealloc) {
    const keep = Math.max(0, Math.min(this.poolMax, Number(target) || 0));
    if (this.freeStack.length > keep) this.freeStack.length = keep;
    return this.freeStack.length;
  }

  stats() { return { tracked: this.map.size, pooledNodes: this.freeStack.length, poolMax: this.poolMax }; }

  assertInvariants() {
    if (this.map.size === 0) return this.head === null && this.tail === null;
    if (!this.head || !this.tail || this.head.prev || this.tail.next) return false;
    let count = 0;
    let node = this.head;
    let previous = null;
    while (node) {
      if (node.prev !== previous || this.map.get(node.key) !== node) return false;
      previous = node;
      node = node.next;
      if (++count > this.map.size) return false;
    }
    return count === this.map.size && previous === this.tail;
  }

  _attachToHead(node) {
    node.prev = null;
    node.next = this.head;
    if (this.head) this.head.prev = node;
    else this.tail = node;
    this.head = node;
  }

  _detach(node) {
    if (node.prev) node.prev.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
    node.prev = null;
    node.next = null;
  }

  _acquireNode(key) {
    const node = this.freeStack.pop() || { key: null, prev: null, next: null };
    node.key = key;
    return node;
  }

  _releaseNode(node) {
    node.key = null;
    node.prev = null;
    node.next = null;
    if (this.freeStack.length < this.poolMax) this.freeStack.push(node);
  }

  _prefillPool(count) {
    for (let i = 0; i < count; i++) this.freeStack.push({ key: null, prev: null, next: null });
  }
}
