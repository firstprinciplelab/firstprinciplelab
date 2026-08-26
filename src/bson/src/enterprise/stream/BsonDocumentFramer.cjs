'use strict';
const { Transform } = require('node:stream');
const { BsonFrameQueue } = require('./BsonFrameQueue.cjs');

class BsonDocumentFramer extends Transform {
  constructor(options = {}) {
    super({ readableObjectMode: true, writableObjectMode: false, signal: options.signal });
    this.queue = new BsonFrameQueue(options);
  }
  _transform(chunk, _encoding, callback) {
    try {
      for (const frame of this.queue.push(chunk)) {
        if (!this.push(frame)) break;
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
module.exports = { BsonDocumentFramer };
