'use strict';

import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { StorageIntegrityError } from '../errors/StorageStudioError.js';
import { secureEqual } from '../support/index.js';

export class IntegrityService {
  constructor(options = {}) { this.algorithm = options.algorithm || 'sha256'; }

  async digest(input, options = {}) {
    if (input && typeof input.pipe === 'function') return this.hashStream(input, options);
    return this.hashBuffer(input, options.algorithm || this.algorithm);
  }

  hashBuffer(buffer, algorithm = this.algorithm) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    return { algorithm, digest: createHash(algorithm).update(bytes).digest('hex'), bytes: bytes.length };
  }

  async hashStream(stream, options = {}) {
    const algorithm = options.algorithm || this.algorithm;
    const hash = createHash(algorithm);
    let bytes = 0;
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        hash.update(buffer);
        callback();
      },
    });
    await pipeline(stream, sink, { signal: options.signal });
    return { algorithm, digest: hash.digest('hex'), bytes };
  }

  async hashUri(engine, uri, options = {}) {
    const stream = await engine.read(uri, options.read || {}, options.context || {});
    return await this.hashStream(stream, options);
  }

  verify(actual, expected, options = {}) {
    const left = String(actual?.digest || actual || '').toLowerCase();
    const right = String(expected?.digest || expected || '').toLowerCase();
    const ok = !!left && !!right && secureEqual(left, right);
    if (!ok && options.throw !== false) throw new StorageIntegrityError('Storage integrity verification failed.', { details: { algorithm: actual?.algorithm || expected?.algorithm || this.algorithm, expected: right || null, actual: left || null } });
    return { ok, expected: right || null, actual: left || null, algorithm: actual?.algorithm || expected?.algorithm || this.algorithm };
  }
}
export default IntegrityService;
