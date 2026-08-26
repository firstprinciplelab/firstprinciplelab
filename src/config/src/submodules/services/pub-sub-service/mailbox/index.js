'use strict';
import { OverflowError } from "../errors/index.js";


// src/submodules/services/pub-sub-service/mailbox/index.js// moved import for { OverflowError }

function nextPow2(n) {
  let p = 1;
  while (p < n) { p <<= 1; }
  return p;
}

function Mailbox(capacity, policy) {
  const cap = nextPow2(capacity > 0 ? capacity : 1);
  this.capacity = cap;
  this.mask = cap - 1;
  this.buffer = new Array(cap);
  this.head = 0; // write
  this.tail = 0; // read
  this.size = 0;
  this.policy = policy || 'drop-new';
  this.scheduled = false;
  this.blockedPending = []; // for 'block' policy: soft back-pressure queue
}

Mailbox.prototype.enqueue = function enqueue(msg) {
  if (this.size === this.capacity) {
    if (this.policy === 'drop-new') {
      return { ok: false, reason: 'overflow', dropped: 1 };
    }
    if (this.policy === 'drop-old' || this.policy === 'latest') {
      // drop oldest
      this.tail = (this.tail + 1) & this.mask;
      this.size -= 1;
    } else if (this.policy === 'block') {
      // Defer into pending; bounded by capacity (soft cap)
      if (this.blockedPending.length >= this.capacity) {
        return { ok: false, reason: 'overflow', dropped: 1 };
      }
      this.blockedPending.push(msg);
      return { ok: false, reason: 'blocked', deferred: 1 };
    }
  }
  this.buffer[this.head] = msg;
  this.head = (this.head + 1) & this.mask;
  this.size += 1;
  return { ok: true, reason: null, deferred: 0 };
};

Mailbox.prototype.dequeue = function dequeue() {
  if (this.size === 0) {
    return null;
  }
  const msg = this.buffer[this.tail];
  this.buffer[this.tail] = undefined;
  this.tail = (this.tail + 1) & this.mask;
  this.size -= 1;

  // If anything was deferred by 'block', move one into ring.
  if (this.blockedPending.length > 0) {
    const pending = this.blockedPending.shift();
    const r = this.enqueue(pending);
    // enqueue should succeed because we just freed a slot
    if (r.ok === false && r.reason !== 'blocked') {
      // if still cannot enqueue, push back to pending best-effort
      this.blockedPending.unshift(pending);
    }
  }
  return msg;
};

Mailbox.prototype.takeBatch = function takeBatch(n) {
  const batch = [];
  let count = 0;
  while (this.size > 0 && count < n) {
    const m = this.dequeue();
    if (m !== null) {
      batch.push(m);
      count += 1;
    } else {
      break;
    }
  }
  return batch;
};

Mailbox.prototype.getSize = function getSize() {
  return this.size;
};

Mailbox.prototype.getPending = function getPending() {
  return this.blockedPending.length;
};

export default Mailbox;
export { Mailbox };


