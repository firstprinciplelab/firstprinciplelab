'use strict';

const { Transform } = require('node:stream');

class BsonEncodeStream extends Transform {
  constructor(runtime, options = {}) {
    super({ writableObjectMode: true, readableObjectMode: false, ...options.streamOptions });
    this.runtime = runtime;
    this.encodeOptions = options.encode || options;
  }

  _transform(document, _encoding, callback) {
    try { callback(null, this.runtime.serialize(document, this.encodeOptions)); }
    catch (error) { callback(error); }
  }
}

module.exports = { BsonEncodeStream };
