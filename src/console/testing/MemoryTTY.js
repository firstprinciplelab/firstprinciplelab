'use strict';

import { Duplex } from 'node:stream';

export class MemoryTTY extends Duplex {
  constructor(options = {}) {
    super({ decodeStrings: false });
    this.isTTY = options.isTTY !== false;
    this.columns = options.columns || 120;
    this.rows = options.rows || 40;
    this.inputs = [...(options.input || [])];
    this.output = [];
    this._inputSent = false;
  }
  _read() {
    if (this._inputSent) return;
    this._inputSent = true;
    for (const value of this.inputs) this.push(`${value}\n`);
    this.push(null);
  }
  _write(chunk, _encoding, callback) { this.output.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)); callback(); }
  text() { return this.output.join(''); }
  clear() { const value = this.text(); this.output.length = 0; return value; }
}
export default MemoryTTY;
