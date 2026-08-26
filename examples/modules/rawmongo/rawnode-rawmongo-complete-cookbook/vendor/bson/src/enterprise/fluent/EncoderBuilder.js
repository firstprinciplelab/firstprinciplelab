'use strict';

class EncoderBuilder {
  constructor(runtime, options = {}) {
    this.runtime = runtime;
    this.options = Object.freeze({ ...options });
  }

  with(options = {}) { return new EncoderBuilder(this.runtime, { ...this.options, ...options }); }
  checkKeys(value = true) { return this.with({ checkKeys: value }); }
  functions(value = true) { return this.with({ serializeFunctions: value }); }
  ignoreUndefined(value = true) { return this.with({ ignoreUndefined: value }); }
  minimumBuffer(bytes) { return this.with({ minInternalBufferSize: bytes }); }
  limits(limits) { return this.with({ limits }); }
  profile(profile) { return this.runtime.withProfile(profile).encoder(this.options); }
  encode(document) { return this.runtime.serialize(document, this.options); }
  lease(document) { return this.runtime.serializeLeased(document, this.options); }
  into(document, target, index = 0) {
    return this.runtime.serializeIntoBuffer(document, target, { ...this.options, index });
  }
  sizeOf(document) { return this.runtime.calculateObjectSize(document, this.options); }
  async encodeAsync(document, options = {}) {
    return this.runtime.serializeAsync(document, { ...this.options, ...options });
  }
}

module.exports = { EncoderBuilder };
