'use strict';

export class DigestBuilder {
  constructor(service, source, options = {}) {
    this.service = service;
    this.source = source;
    this.options = Object.freeze({ ...options });
    Object.freeze(this);
  }

  using(algorithm) { return this._with({ algorithm }); }
  as(encoding) { return this._with({ encoding }); }
  canonical(version = 'canonical-v2', options = {}) { return this._with({ canonical: version, canonicalOptions: options }); }
  limit(maxBytes) { return this._with({ maxBytes }); }
  deadline(timeoutMs) { return this._with({ timeoutMs }); }
  signal(signal) { return this._with({ signal }); }

  run() {
    if (this.options.stream === true || this.source?.[Symbol.asyncIterator]) return this.service.sumStream(this.source, this.options);
    return this.service.sum(this.source, this.options);
  }

  file() { return this.service.sumFile(this.source, this.options); }
  stream() { return this.service.sumStream(this.source, { ...this.options, stream: true }); }

  _with(changes) { return new DigestBuilder(this.service, this.source, { ...this.options, ...changes }); }
}

export default DigestBuilder;
