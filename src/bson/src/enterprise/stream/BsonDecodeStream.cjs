'use strict';
const { Transform } = require('node:stream');
const { BsonFrameQueue } = require('./BsonFrameQueue.cjs');

class BsonDecodeStream extends Transform {
  constructor(runtime, options = {}) {
    if (!runtime) throw new TypeError('BsonDecodeStream requires a BSON runtime');
    super({ writableObjectMode: false, readableObjectMode: true, signal: options.signal });
    this.runtime = runtime;
    this.decodeOptions = { ...(options.decode || options) };
    delete this.decodeOptions.signal;
    this.queue = new BsonFrameQueue({
      maxDocumentBytes: options.maxDocumentBytes || runtime.profile.limits.maxDocumentBytes,
      maxBufferedBytes: options.maxBufferedBytes,
    });
  }
  _transform(chunk, _encoding, callback) {
    try {
      for (const frame of this.queue.push(chunk)) {
        if (!this.push(this.runtime.decode(frame, this.decodeOptions))) break;
      }
      callback();
    } catch (error) { callback(error); }
  }
  _flush(callback) {
    try { this.queue.finish(); callback(); }
    catch (error) { callback(error); }
  }
  snapshot() { return this.queue.snapshot(); }
}
module.exports = { BsonDecodeStream };
