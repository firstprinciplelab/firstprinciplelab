import { UdpErrorCode } from './errors.js';

const EMPTY = Symbol('empty');

function positiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new TypeError(`${name} must be a positive safe integer`);
  }
  return value;
}

function nonNegativeInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative safe integer`);
  }
  return value;
}

/**
 * Fixed-allocation O(1) queue with both item and byte ceilings. It deliberately
 * exposes admission results instead of pretending a full queue accepted data.
 */
export class BoundedRingQueue {
  #buffer;
  #head = 0;
  #tail = 0;
  #length = 0;
  #bytes = 0;
  #maxItems;
  #maxBytes;
  #sizeOf;

  constructor({
    maxItems = 1024,
    maxBytes = 8 * 1024 * 1024,
    sizeOf = defaultSizeOf,
  } = {}) {
    this.#maxItems = positiveInteger(maxItems, 'maxItems');
    this.#maxBytes = positiveInteger(maxBytes, 'maxBytes');
    if (typeof sizeOf !== 'function') throw new TypeError('sizeOf must be a function');
    this.#sizeOf = sizeOf;
    this.#buffer = new Array(this.#maxItems).fill(EMPTY);
  }

  get length() { return this.#length; }
  get bytes() { return this.#bytes; }
  get maxItems() { return this.#maxItems; }
  get maxBytes() { return this.#maxBytes; }
  get remainingItems() { return this.#maxItems - this.#length; }
  get remainingBytes() { return this.#maxBytes - this.#bytes; }
  get isEmpty() { return this.#length === 0; }
  get isFull() { return this.#length >= this.#maxItems || this.#bytes >= this.#maxBytes; }

  tryPush(value, { bytes = undefined } = {}) {
    const measured = bytes === undefined ? this.#sizeOf(value) : bytes;
    nonNegativeInteger(measured, 'bytes');

    if (measured > this.#maxBytes) {
      return Object.freeze({
        accepted: false,
        code: UdpErrorCode.CAPACITY_EXCEEDED,
        reason: 'item_exceeds_byte_capacity',
        bytes: measured,
        queuedItems: this.#length,
        queuedBytes: this.#bytes,
      });
    }
    if (this.#length >= this.#maxItems) {
      return Object.freeze({
        accepted: false,
        code: UdpErrorCode.QUEUE_FULL,
        reason: 'item_capacity',
        bytes: measured,
        queuedItems: this.#length,
        queuedBytes: this.#bytes,
      });
    }
    if (this.#bytes + measured > this.#maxBytes) {
      return Object.freeze({
        accepted: false,
        code: UdpErrorCode.QUEUE_FULL,
        reason: 'byte_capacity',
        bytes: measured,
        queuedItems: this.#length,
        queuedBytes: this.#bytes,
      });
    }

    this.#buffer[this.#tail] = { value, bytes: measured };
    this.#tail = (this.#tail + 1) % this.#maxItems;
    this.#length += 1;
    this.#bytes += measured;
    return Object.freeze({
      accepted: true,
      code: null,
      reason: null,
      bytes: measured,
      queuedItems: this.#length,
      queuedBytes: this.#bytes,
    });
  }

  peek() {
    if (this.#length === 0) return undefined;
    return this.#buffer[this.#head].value;
  }

  shift() {
    if (this.#length === 0) return undefined;
    const entry = this.#buffer[this.#head];
    this.#buffer[this.#head] = EMPTY;
    this.#head = (this.#head + 1) % this.#maxItems;
    this.#length -= 1;
    this.#bytes -= entry.bytes;
    return entry.value;
  }

  clear(onDrop = undefined) {
    if (onDrop !== undefined && typeof onDrop !== 'function') {
      throw new TypeError('onDrop must be a function when provided');
    }
    let count = 0;
    while (this.#length > 0) {
      const value = this.shift();
      count += 1;
      onDrop?.(value);
    }
    return count;
  }

  *values() {
    for (let offset = 0; offset < this.#length; offset += 1) {
      const index = (this.#head + offset) % this.#maxItems;
      yield this.#buffer[index].value;
    }
  }

  [Symbol.iterator]() { return this.values(); }
}

export function defaultSizeOf(value) {
  if (Buffer.isBuffer(value) || ArrayBuffer.isView(value)) return value.byteLength;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (typeof value === 'string') return Buffer.byteLength(value);
  if (value && Number.isSafeInteger(value.byteLength) && value.byteLength >= 0) {
    return value.byteLength;
  }
  return 0;
}
