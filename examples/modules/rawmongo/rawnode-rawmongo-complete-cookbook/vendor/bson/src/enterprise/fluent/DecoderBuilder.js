'use strict';

class DecoderBuilder {
  constructor(runtime, options = {}) {
    this.runtime = runtime;
    this.options = Object.freeze({ ...options });
  }

  with(options = {}) { return new DecoderBuilder(this.runtime, { ...this.options, ...options }); }
  promoteValues(value = true) { return this.with({ promoteValues: value }); }
  promoteLongs(value = true) { return this.with({ promoteLongs: value }); }
  promoteBuffers(value = true) { return this.with({ promoteBuffers: value }); }
  bigInt64(value = true) { return this.with({ useBigInt64: value }); }
  bsonRegExp(value = true) { return this.with({ bsonRegExp: value }); }
  raw(value = true) { return this.with({ raw: value }); }
  utf8(value = true) { return this.with({ validation: { utf8: value } }); }
  limits(limits) { return this.with({ limits }); }
  profile(profile) { return this.runtime.withProfile(profile).decoder(this.options); }
  decode(bytes) { return this.runtime.deserialize(bytes, this.options); }
  view(bytes, options = {}) { return this.runtime.view(bytes, { ...this.options, ...options }); }
  async decodeAsync(bytes, options = {}) {
    return this.runtime.deserializeAsync(bytes, { ...this.options, ...options });
  }
}

module.exports = { DecoderBuilder };
