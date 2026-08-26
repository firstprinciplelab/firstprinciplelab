'use strict';
const { BsonFrameQueue } = require('./BsonFrameQueue.cjs');

class BsonSequenceDecoder {
  constructor(runtime, options = {}) {
    if (!runtime) throw new TypeError('BsonSequenceDecoder requires a BSON runtime');
    this.runtime = runtime;
    this.options = options;
  }
  async *decode(iterable) {
    const queue = new BsonFrameQueue({
      maxDocumentBytes: this.options.maxDocumentBytes || this.runtime.profile.limits.maxDocumentBytes,
      maxBufferedBytes: this.options.maxBufferedBytes,
    });
    for await (const chunk of iterable) {
      for (const frame of queue.push(chunk)) yield this.runtime.decode(frame, this.options.decode || {});
    }
    queue.finish();
  }
}
module.exports = { BsonSequenceDecoder };
