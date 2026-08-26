'use strict';
export class JsonCodec {
  constructor(options = {}) { this.name = 'json'; this.encoding = options.encoding || 'utf8'; }
  encode(value) { return Buffer.from(JSON.stringify(value), this.encoding); }
  decode(buffer) { return JSON.parse(Buffer.from(buffer).toString(this.encoding)); }
}
export default JsonCodec;
