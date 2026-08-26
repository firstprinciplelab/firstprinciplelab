'use strict';

import { EventEmitter } from 'node:events';

export class MemoryTTY extends EventEmitter {
  constructor(options = {}) {
    super();
    this.isTTY = options.isTTY !== false;
    this.columns = Number(options.columns) || 80;
    this.rows = Number(options.rows) || 24;
    this.colorDepth = Number(options.colorDepth) || 24;
    this.chunks = [];
    this.backpressureEvery = Number(options.backpressureEvery) || 0;
    this._writes = 0;
  }

  getColorDepth() { return this.colorDepth; }

  write(chunk) {
    this.chunks.push(String(chunk));
    this._writes++;
    if (this.backpressureEvery > 0 && this._writes % this.backpressureEvery === 0) {
      queueMicrotask(() => this.emit('drain'));
      return false;
    }
    return true;
  }

  resize(columns, rows = this.rows) {
    this.columns = columns;
    this.rows = rows;
    this.emit('resize');
  }

  toString() { return this.chunks.join(''); }
  clear() { this.chunks.length = 0; }
}

export default MemoryTTY;
