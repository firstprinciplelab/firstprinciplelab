'use strict';

// src/udp/utils/buffer-pool.js

export class BufferPool {
  /**
   * @param {number} slabSize - Size of chunks to allocate (default 8KB)
   */
  constructor(slabSize = 8192) {
    this.slabSize = slabSize;
    this.offset = 0;
    this.slab = Buffer.allocUnsafe(slabSize); // "Unsafe" is faster (no zero-fill)
  }

  /**
   * Allocates a slice of the current slab.
   * If the requested size doesn't fit, it allocates a new slab.
   * @param {number} size - Number of bytes needed
   * @returns {Buffer} A view of the memory (not a copy)
   */
  alloc(size) {
    // If the request is huge, just give it a dedicated buffer
    // (We don't want one huge packet to fragment our slab)
    if (size > this.slabSize) {
      return Buffer.allocUnsafe(size);
    }

    // If not enough space left in current slab, create a new one
    if (this.offset + size > this.slabSize) {
      this.slab = Buffer.allocUnsafe(this.slabSize);
      this.offset = 0;
    }

    // Return the slice
    const slice = this.slab.subarray(this.offset, this.offset + size);
    this.offset += size;
    return slice;
  }
}

// Export a singleton for the app to use globally
export const globalPool = new BufferPool();
