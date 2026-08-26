'use strict';

class BsonRecorder {
  constructor(runtime) {
    if (!runtime) throw new TypeError('BsonRecorder requires a BSON runtime');
    this.runtime = runtime;
    this.entries = [];
  }

  serialize(document, options = {}) {
    const before = this.runtime.diagnostics();
    const bytes = this.runtime.serialize(document, options);
    const after = this.runtime.diagnostics();
    this.entries.push(Object.freeze({ operation: 'serialize', bytes: bytes.byteLength, before, after }));
    return bytes;
  }

  deserialize(bytes, options = {}) {
    const before = this.runtime.diagnostics();
    const value = this.runtime.deserialize(bytes, options);
    const after = this.runtime.diagnostics();
    this.entries.push(Object.freeze({ operation: 'deserialize', bytes: bytes.byteLength, before, after }));
    return value;
  }

  clear() { this.entries.length = 0; }
  all() { return Object.freeze(this.entries.slice()); }
}

module.exports = { BsonRecorder };
