'use strict';

import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { FakeClock } from '../mocking/FakeClock.mjs';

export class MemoryTTY extends Writable {
  constructor(options = {}) {
    super({ decodeStrings: false });
    this.isTTY = options.isTTY !== false;
    this.columns = options.columns || 80;
    this.rows = options.rows || 24;
    this.chunks = [];
  }
  _write(chunk, _encoding, callback) { this.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString() : String(chunk)); callback(); }
  toString() { return this.chunks.join(''); }
  clear() { this.chunks.length = 0; }
}

export class OutputRecorder extends EventEmitter {
  constructor() { super(); this.records = []; }
  write(type, value) { const record = { type, value: String(value), timestamp: Date.now() }; this.records.push(record); this.emit('record', record); return true; }
  text(type = null) { return this.records.filter((record) => !type || record.type === type).map((record) => record.value).join(''); }
  clear() { this.records.length = 0; }
}

export { FakeClock };
