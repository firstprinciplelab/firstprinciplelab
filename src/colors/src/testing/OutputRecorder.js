'use strict';

import { MemoryTTY } from './MemoryTTY.js';

export class OutputRecorder extends MemoryTTY {
  constructor(options = {}) {
    super(options);
    this.frames = [];
  }

  write(chunk) {
    const accepted = super.write(chunk);
    this.frames.push(String(chunk));
    return accepted;
  }

  snapshot() {
    return {
      output: this.toString(),
      frames: this.frames.slice(),
      writes: this._writes,
      bytes: Buffer.byteLength(this.toString()),
    };
  }

  reset() {
    this.clear();
    this.frames.length = 0;
    this._writes = 0;
  }
}

export default OutputRecorder;
