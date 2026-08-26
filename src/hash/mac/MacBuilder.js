'use strict';

export class MacBuilder {
  constructor(service, key, data, options = {}) {
    this.service = service;
    this.key = key;
    this.data = data;
    this.options = Object.freeze({ ...options });
    Object.freeze(this);
  }

  using(algorithm) { return this._with({ algorithm }); }
  as(encoding) { return this._with({ encoding }); }
  context(context) { return this._with({ context }); }
  canonical(version = 'canonical-v2', options = {}) { return this._with({ canonical: version, canonicalOptions: options }); }
  limit(maxBytes) { return this._with({ maxBytes }); }
  deadline(timeoutMs) { return this._with({ timeoutMs }); }
  signal(signal) { return this._with({ signal }); }
  sign() { return this.service.sign(this.key, this.data, this.options); }
  verify(signature) { return this.service.verify(this.key, this.data, signature, this.options); }
  signStream() { return this.service.signStream(this.key, this.data, this.options); }

  _with(changes) { return new MacBuilder(this.service, this.key, this.data, { ...this.options, ...changes }); }
}

export default MacBuilder;
