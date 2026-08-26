'use strict';

export class TokenBuilder {
  constructor(runtime, payload = {}, options = {}) {
    this.runtime = runtime;
    this.payload = { ...payload };
    this.options = { ...options };
    this.key = options.key;
  }
  claim(name, value) { this.payload[name] = value; return this; }
  claims(values = {}) { Object.assign(this.payload, values); return this; }
  subject(value) { return this.claim('sub', value); }
  issuer(value) { return this.claim('iss', value); }
  audience(value) { return this.claim('aud', value); }
  nonce(value) { return this.claim('nonce', value); }
  session(value) { return this.claim('sid', value); }
  tenant(value) { return this.claim('tid', value); }
  id(value = true) { this.options.jwtid = value; return this; }
  expiresIn(value) { this.options.expiresIn = value; return this; }
  notBefore(value) { this.options.notBefore = value; return this; }
  type(value) { this.options.typ = value; return this; }
  algorithm(value) { this.options.algorithm = value; return this; }
  keyId(value) { this.options.kid = value; return this; }
  header(name, value) { this.options.header = { ...(this.options.header || {}), [name]: value }; return this; }
  headers(values = {}) { this.options.header = { ...(this.options.header || {}), ...values }; return this; }
  as(profile) { this.options.tokenProfile = profile; return this; }
  using(key) { this.key = key; return this; }
  context(values = {}) { this.options.context = { ...(this.options.context || {}), ...values }; return this; }
  async sign(options = {}) { return await this.runtime.sign(this.payload, { ...this.options, ...options, key: options.key ?? this.key }); }
}

export default TokenBuilder;
