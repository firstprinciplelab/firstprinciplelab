'use strict';
export class BinaryCodec {
  constructor() { this.name = 'binary'; }
  encode(value) { return Buffer.isBuffer(value) ? value : Buffer.from(value); }
  decode(buffer) { return Buffer.from(buffer); }
}
export default BinaryCodec;
