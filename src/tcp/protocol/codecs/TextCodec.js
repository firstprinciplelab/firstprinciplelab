'use strict';
export class TextCodec {
  constructor(options = {}) { this.name = 'text'; this.encoding = options.encoding || 'utf8'; }
  encode(value) { return Buffer.from(String(value), this.encoding); }
  decode(buffer) { return Buffer.from(buffer).toString(this.encoding); }
}
export default TextCodec;
