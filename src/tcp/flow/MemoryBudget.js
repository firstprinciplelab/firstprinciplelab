'use strict';
import { TcpCapacityError } from '../errors/TcpError.js';

export class MemoryBudget {
  constructor(options = {}) {
    this.name = options.name || 'tcp';
    this.maxBytes = Math.max(0, Number(options.maxBytes) || 0);
    this.usedBytes = 0;
    this.maxSeenBytes = 0;
    this.rejections = 0;
  }
  canReserve(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    return this.maxBytes === 0 || this.usedBytes + n <= this.maxBytes;
  }
  reserve(bytes, meta = null) {
    const n = Math.max(0, Number(bytes) || 0);
    if (!this.canReserve(n)) {
      this.rejections++;
      throw new TcpCapacityError(`${this.name} memory budget exceeded`, { code: 'TCP_MEMORY_BUDGET_EXCEEDED', meta: { requestedBytes: n, usedBytes: this.usedBytes, maxBytes: this.maxBytes, ...(meta || {}) } });
    }
    this.usedBytes += n;
    if (this.usedBytes > this.maxSeenBytes) this.maxSeenBytes = this.usedBytes;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.release(n);
    };
  }
  release(bytes) { this.usedBytes = Math.max(0, this.usedBytes - Math.max(0, Number(bytes) || 0)); }
  snapshot() { return { name: this.name, maxBytes: this.maxBytes, usedBytes: this.usedBytes, maxSeenBytes: this.maxSeenBytes, rejections: this.rejections }; }
}
export default MemoryBudget;
