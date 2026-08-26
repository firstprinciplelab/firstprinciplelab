'use strict';

function createMalformedCorpus() {
  return Object.freeze([
    Object.freeze({ name: 'too-short', bytes: Buffer.from([4, 0, 0, 0]) }),
    Object.freeze({ name: 'missing-terminator', bytes: Buffer.from([12, 0, 0, 0, 16, 97, 0, 1, 0, 0, 0, 1]) }),
    Object.freeze({ name: 'oversized-length', bytes: Buffer.from([64, 0, 0, 0, 0]) }),
    Object.freeze({ name: 'invalid-string-length', bytes: Buffer.from([14, 0, 0, 0, 2, 97, 0, 0xff, 0xff, 0xff, 0xff, 0, 0, 0]) }),
    Object.freeze({ name: 'unknown-type', bytes: Buffer.from([8, 0, 0, 0, 0x42, 97, 0, 0]) }),
  ]);
}
module.exports = { createMalformedCorpus };
