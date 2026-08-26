'use strict';

import { Transform } from 'node:stream';

export class FaultInjector extends Transform {
  constructor(options = {}) {
    super();
    this.dropEvery = Math.max(0, Number(options.dropEvery) || 0);
    this.delayMs = Math.max(0, Number(options.delayMs) || 0);
    this.corruptEvery = Math.max(0, Number(options.corruptEvery) || 0);
    this.count = 0;
  }
  _transform(chunk, _encoding, callback) {
    this.count++;
    if (this.dropEvery && this.count % this.dropEvery === 0) return callback();
    const output = Buffer.from(chunk);
    if (this.corruptEvery && this.count % this.corruptEvery === 0 && output.length) output[output.length - 1] ^= 0xff;
    if (this.delayMs) setTimeout(() => callback(null, output), this.delayMs);
    else callback(null, output);
  }
}
export default FaultInjector;
