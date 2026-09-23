'use strict';

import { createHash } from 'node:crypto';
import { Writable } from 'node:stream';
import { createWriteStream } from 'node:fs';

export class HashingFileSink extends Writable {
  constructor(filePath, options = {}) {
    super({ highWaterMark: options.highWaterMark || 256 * 1024 });
    this.filePath = filePath;
    this.hash = createHash('sha256');
    this.bytes = 0;
    this.digest = null;
    this.file = createWriteStream(filePath, {
      flags: options.flags || 'wx',
      mode: options.mode ?? 0o600,
      highWaterMark: options.highWaterMark || 256 * 1024,
    });
    this.file.on('error', (error) => this.destroy(error));
  }

  _write(chunk, encoding, callback) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
    this.hash.update(bytes);
    this.bytes += bytes.length;
    if (this.file.write(bytes)) callback();
    else this.file.once('drain', callback);
  }

  _final(callback) {
    this.file.end();
    this.file.once('finish', () => {
      this.digest = this.hash.digest('hex');
      callback();
    });
  }

  _destroy(error, callback) {
    this.file.destroy();
    callback(error);
  }

  result() {
    if (!this.digest) throw new Error('HashingFileSink has not finished.');
    return Object.freeze({ bytes: this.bytes, sha256: this.digest, path: this.filePath });
  }
}

export default HashingFileSink;
