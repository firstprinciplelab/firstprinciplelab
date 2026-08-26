'use strict';

import { Writable } from 'node:stream';

export class OutputRecorder extends Writable {
  constructor(options = {}) {
    super({ decodeStrings: false });
    this.isTTY = options.isTTY === true;
    this.columns = options.columns || 120;
    this.rows = options.rows || 40;
    this.chunks = [];
  }
  _write(chunk, _encoding, callback) { this.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)); callback(); }
  text() { return this.chunks.join(''); }
  lines() { return this.text().split(/\r?\n/); }
  clear() { const value = this.text(); this.chunks.length = 0; return value; }
}
export default OutputRecorder;
