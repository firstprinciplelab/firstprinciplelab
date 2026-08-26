'use strict';
const { Transform } = require('node:stream');

class BsonEncodeStream extends Transform {
  constructor(runtime, options = {}) {
    if (!runtime) throw new TypeError('BsonEncodeStream requires a BSON runtime');
    super({ writableObjectMode: true, readableObjectMode: false, signal: options.signal });
    this.runtime = runtime;
    this.encodeOptions = { ...(options.encode || options) };
    delete this.encodeOptions.signal;
  }
  _transform(document, _encoding, callback) {
    try {
      const bytes = this.runtime.encode(document, this.encodeOptions);
      this.push(bytes);
      callback();
    } catch (error) { callback(error); }
  }
}
module.exports = { BsonEncodeStream };
