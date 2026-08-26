'use strict';

import { Buffer } from 'node:buffer';
import { frameMessage, FRAME_TYPE } from '../utils/Framer.js';

function generator(seed = 0x9e3779b9) {
  let value = seed >>> 0;
  return () => { value ^= value << 13; value ^= value >>> 17; value ^= value << 5; return (value >>> 0) / 0x100000000; };
}

export class FrameFuzzer {
  constructor(options = {}) { this.random = generator(Number(options.seed) || 1); this.maxPayloadBytes = Math.max(0, Number(options.maxPayloadBytes) || 1024); }
  bytes(length) { const output = Buffer.allocUnsafe(length); for (let index = 0; index < length; index++) output[index] = Math.floor(this.random() * 256); return output; }
  valid(type = FRAME_TYPE.BINARY, length = Math.floor(this.random() * this.maxPayloadBytes)) { const [header, body] = frameMessage(this.bytes(length), type); return Buffer.concat([header, body]); }
  oversized(length = this.maxPayloadBytes + 1) { const header = Buffer.alloc(5); header.writeUInt32BE(length, 0); header[4] = FRAME_TYPE.BINARY; return header; }
  unknownType(length = 0, type = 255) { const header = Buffer.alloc(5); header.writeUInt32BE(length, 0); header[4] = type; return header; }
  fragments(buffer, maxChunk = 8) { const output = []; let offset = 0; while (offset < buffer.length) { const length = Math.max(1, Math.min(buffer.length - offset, 1 + Math.floor(this.random() * maxChunk))); output.push(buffer.subarray(offset, offset + length)); offset += length; } return output; }
}
export default FrameFuzzer;
