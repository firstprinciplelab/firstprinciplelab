'use strict';

const { ByteUtils } = require('../../utils/byte-utils');
const { BSONConfigurationError, BSONLimitError } = require('../errors');

function positiveSafeInteger(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new BSONConfigurationError(`${name} must be a positive safe integer`, {
      code: 'BSON_INVALID_MEMORY_CONFIGURATION',
      actual: value,
    });
  }
  return value;
}

function nextPowerOfTwo(value) {
  if (value <= 1024) return 1024;
  if (value <= 1024 * 1024) return 2 ** Math.ceil(Math.log2(value));
  const mebibyte = 1024 * 1024;
  return Math.ceil(value / mebibyte) * mebibyte;
}

class BufferLease {
  #arena;
  #released = false;

  constructor(arena, buffer, size) {
    this.#arena = arena;
    this.buffer = buffer;
    this.byteLength = size;
  }

  get released() { return this.#released; }

  release() {
    if (this.#released) return false;
    this.#released = true;
    const buffer = this.buffer;
    this.buffer = null;
    this.#arena._release(buffer);
    return true;
  }
}

class BsonBufferLease {
  #lease;
  #view;
  #released = false;
  #onRelease;

  constructor(lease, byteLength, onRelease = null) {
    if (!(lease instanceof BufferLease) || lease.released || !lease.buffer) {
      throw new BSONConfigurationError('A live BufferLease is required', {
        code: 'BSON_INVALID_BUFFER_LEASE',
      });
    }
    if (!Number.isSafeInteger(byteLength) || byteLength < 0 || byteLength > lease.byteLength) {
      throw new BSONConfigurationError('Invalid serialized BSON lease length', {
        code: 'BSON_INVALID_BUFFER_LEASE_LENGTH',
        actual: byteLength,
      });
    }
    this.#lease = lease;
    this.#view = lease.buffer.subarray(0, byteLength);
    this.#onRelease = typeof onRelease === 'function' ? onRelease : null;
    this.byteLength = byteLength;
    this.capacity = lease.byteLength;
  }

  get released() { return this.#released; }

  get bytes() { return this.buffer; }

  get buffer() {
    if (this.#released || !this.#view) {
      const { BSONOwnershipError } = require('../errors');
      throw new BSONOwnershipError('Serialized BSON buffer lease has been released', {
        code: 'BSON_BUFFER_LEASE_RELEASED',
      });
    }
    return this.#view;
  }

  toOwnedBuffer() {
    const view = this.buffer;
    const output = ByteUtils.allocateUnsafe(view.byteLength);
    output.set(view, 0);
    return output;
  }

  release() {
    if (this.#released) return false;
    this.#released = true;
    this.#view = null;
    const lease = this.#lease;
    this.#lease = null;
    lease.release();
    this.#onRelease?.();
    this.#onRelease = null;
    return true;
  }

  [Symbol.dispose]() { this.release(); }
}

class ByteArena {
  #bins = new Map();
  #retainedBytes = 0;
  #leasedBytes = 0;
  #highWaterBytes = 0;
  #allocations = 0;
  #reuses = 0;
  #drops = 0;
  #grows = 0;
  #closed = false;

  constructor(options = {}) {
    this.minBytes = positiveSafeInteger(options.minBytes ?? options.initialBytes ?? 64 * 1024, 'ByteArena.minBytes');
    this.maxLeaseBytes = positiveSafeInteger(options.maxLeaseBytes ?? 256 * 1024 * 1024, 'ByteArena.maxLeaseBytes');
    this.maxRetainedBytes = positiveSafeInteger(options.maxRetainedBytes ?? 64 * 1024 * 1024, 'ByteArena.maxRetainedBytes');
    this.maxBuffersPerBin = positiveSafeInteger(options.maxBuffersPerBin ?? 4, 'ByteArena.maxBuffersPerBin');
    this.zeroOnRelease = options.zeroOnRelease === true;
  }

  setMinimumBytes(bytes) {
    this.minBytes = Math.max(this.minBytes, positiveSafeInteger(bytes, 'ByteArena.minBytes'));
    return this;
  }

  acquire(requestedBytes = this.minBytes) {
    if (this.#closed) throw new BSONConfigurationError('ByteArena is closed', { code: 'BSON_ARENA_CLOSED' });
    positiveSafeInteger(requestedBytes, 'requestedBytes');
    const required = Math.max(requestedBytes, this.minBytes);
    if (required > this.maxLeaseBytes) {
      throw new BSONLimitError(`Requested BSON buffer lease ${required} exceeds ${this.maxLeaseBytes}`, {
        code: 'BSON_MAX_LEASE_BYTES_EXCEEDED',
        expected: this.maxLeaseBytes,
        actual: required,
      });
    }

    const size = nextPowerOfTwo(required);
    let bin = this.#bins.get(size);
    let buffer;
    if (bin?.length) {
      buffer = bin.pop();
      this.#retainedBytes -= size;
      this.#reuses++;
    } else {
      buffer = ByteUtils.allocateUnsafe(size);
      this.#allocations++;
    }

    this.#leasedBytes += size;
    this.#highWaterBytes = Math.max(this.#highWaterBytes, this.#leasedBytes);
    return new BufferLease(this, buffer, size);
  }

  grow(lease, requiredBytes, usedBytes = 0) {
    if (!(lease instanceof BufferLease) || lease.released || !lease.buffer) {
      throw new BSONConfigurationError('A live BufferLease is required for growth', {
        code: 'BSON_INVALID_BUFFER_LEASE',
      });
    }
    if (requiredBytes <= lease.byteLength) return lease;
    const next = this.acquire(requiredBytes);
    if (usedBytes > 0) next.buffer.set(lease.buffer.subarray(0, usedBytes), 0);
    lease.release();
    this.#grows++;
    return next;
  }

  _release(buffer) {
    if (!buffer) return;
    const size = buffer.byteLength;
    this.#leasedBytes = Math.max(0, this.#leasedBytes - size);
    if (this.zeroOnRelease) buffer.fill(0);

    let bin = this.#bins.get(size);
    const canRetain =
      !this.#closed &&
      this.#retainedBytes + size <= this.maxRetainedBytes &&
      (!bin || bin.length < this.maxBuffersPerBin);

    if (!canRetain) {
      this.#drops++;
      return;
    }
    if (!bin) {
      bin = [];
      this.#bins.set(size, bin);
    }
    bin.push(buffer);
    this.#retainedBytes += size;
  }

  clear() {
    this.#bins.clear();
    this.#retainedBytes = 0;
  }

  close() {
    this.#closed = true;
    this.clear();
  }

  snapshot() {
    return Object.freeze({
      closed: this.#closed,
      minBytes: this.minBytes,
      maxLeaseBytes: this.maxLeaseBytes,
      retainedBytes: this.#retainedBytes,
      leasedBytes: this.#leasedBytes,
      highWaterBytes: this.#highWaterBytes,
      allocations: this.#allocations,
      reuses: this.#reuses,
      drops: this.#drops,
      grows: this.#grows,
      bins: Object.freeze(Array.from(this.#bins, ([size, buffers]) => ({ size, buffers: buffers.length }))),
    });
  }
}

module.exports = { ByteArena, BufferLease, BsonBufferLease, nextPowerOfTwo };
