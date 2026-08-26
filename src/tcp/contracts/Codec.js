'use strict';
export class Codec {
  constructor(name) { this.name = String(name || 'codec'); }
  encode() { throw new Error('Codec.encode() must be implemented'); }
  decode() { throw new Error('Codec.decode() must be implemented'); }
}
export default Codec;
