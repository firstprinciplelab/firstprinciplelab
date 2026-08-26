'use strict';

import { RawMongoBackpressureError, RawMongoConfigurationError } from '../errors.js';

const EMPTY = Symbol('rawmongo.dequeue.empty');

function integer(value, name, minimum = 0) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum) {
    throw new RawMongoConfigurationError(`${name} must be a safe integer >= ${minimum}.`, {
      code: 'RAWMONGO_BOUNDED_DEQUE_INVALID',
      details: { name, value },
    });
  }
  return number;
}

function defaultSizeOf(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (Number.isSafeInteger(value.byteLength) && value.byteLength >= 0) return value.byteLength;
  if (Number.isSafeInteger(value.bytes) && value.bytes >= 0) return value.bytes;
  return 1;
}

/** Fixed-allocation O(1) FIFO deque with item and byte admission ceilings. */
export class BoundedDeque {
  constructor(options = {}) {
    this.name = String(options.name || 'rawmongo-queue');
    this.maxItems = integer(options.maxItems ?? 1024, `${this.name}.maxItems`, 1);
    this.maxBytes = integer(options.maxBytes ?? Number.MAX_SAFE_INTEGER, `${this.name}.maxBytes`, 1);
    this.sizeOf = typeof options.sizeOf === 'function' ? options.sizeOf : defaultSizeOf;
    this.items = new Array(this.maxItems).fill(EMPTY);
    this.head = 0;
    this.tail = 0;
    this.length = 0;
    this.bytes = 0;
    this.accepted = 0;
    this.rejected = 0;
    this.shifted = 0;
  }

  get isEmpty() { return this.length === 0; }
  get isFull() { return this.length >= this.maxItems || this.bytes >= this.maxBytes; }
  get remainingItems() { return this.maxItems - this.length; }
  get remainingBytes() { return this.maxBytes - this.bytes; }

  tryPush(value, options = {}) {
    const bytes = integer(options.bytes ?? this.sizeOf(value), 'queue item bytes', 0);
    if (this.length >= this.maxItems || this.bytes + bytes > this.maxBytes) {
      this.rejected++;
      return Object.freeze({
        accepted: false,
        reason: this.length >= this.maxItems ? 'item-capacity' : 'byte-capacity',
        bytes,
        snapshot: this.snapshot(),
      });
    }
    const token = options.token || Symbol(this.name);
    this.items[this.tail] = { value, bytes, token, cancelled: false };
    this.tail = (this.tail + 1) % this.maxItems;
    this.length++;
    this.bytes += bytes;
    this.accepted++;
    return Object.freeze({ accepted: true, token, bytes });
  }

  push(value, options = {}) {
    const result = this.tryPush(value, options);
    if (result.accepted) return result.token;
    throw new RawMongoBackpressureError(`RawMongo bounded queue [${this.name}] is full.`, {
      code: 'RAWMONGO_QUEUE_FULL',
      phase: options.phase || 'admission',
      delivery: options.delivery || 'notAdmitted',
      details: { reason: result.reason, bytes: result.bytes, queue: result.snapshot },
    });
  }

  shiftEntry() {
    while (this.length > 0) {
      const entry = this.items[this.head];
      this.items[this.head] = EMPTY;
      this.head = (this.head + 1) % this.maxItems;
      this.length--;
      if (entry !== EMPTY) {
        this.bytes = Math.max(0, this.bytes - entry.bytes);
        this.shifted++;
        if (!entry.cancelled) return entry;
      }
    }
    return null;
  }

  shift() { return this.shiftEntry()?.value; }
  peekEntry() { return this.length ? this.items[this.head] : null; }
  peek() { const entry = this.peekEntry(); return entry && entry !== EMPTY ? entry.value : undefined; }

  cancel(token) {
    if (!token || this.length === 0) return false;
    for (let index = 0, cursor = this.head; index < this.length; index++, cursor = (cursor + 1) % this.maxItems) {
      const entry = this.items[cursor];
      if (entry !== EMPTY && entry.token === token && !entry.cancelled) {
        entry.cancelled = true;
        return true;
      }
    }
    return false;
  }

  clear(dispose = null) {
    let removed = 0;
    while (this.length) {
      const entry = this.shiftEntry();
      if (!entry) continue;
      removed++;
      try { dispose?.(entry.value, entry); } catch {}
    }
    this.head = 0;
    this.tail = 0;
    this.bytes = 0;
    return removed;
  }

  *values() {
    for (let index = 0, cursor = this.head; index < this.length; index++, cursor = (cursor + 1) % this.maxItems) {
      const entry = this.items[cursor];
      if (entry !== EMPTY && !entry.cancelled) yield entry.value;
    }
  }

  snapshot() {
    return Object.freeze({
      name: this.name,
      length: this.length,
      bytes: this.bytes,
      maxItems: this.maxItems,
      maxBytes: this.maxBytes,
      remainingItems: this.remainingItems,
      remainingBytes: this.remainingBytes,
      accepted: this.accepted,
      rejected: this.rejected,
      shifted: this.shifted,
    });
  }
}

export default BoundedDeque;
