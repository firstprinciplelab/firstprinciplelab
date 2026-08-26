'use strict';

export class VerificationBuilder {
  constructor(runtime, token, options = {}) {
    this.runtime = runtime;
    this.token = token;
    this.options = { ...options };
    this.key = options.key;
  }
  as(profile) { this.options.tokenProfile = profile; return this; }
  fromIssuer(value) { this.options.issuer = value; return this; }
  forAudience(value) { this.options.audience = value; return this; }
  subject(value) { this.options.subject = value; return this; }
  nonce(value) { this.options.nonce = value; return this; }
  require(...claims) { this.options.requiredClaims = [...(this.options.requiredClaims || []), ...claims.flat()]; return this; }
  forbid(...claims) { this.options.forbiddenClaims = [...(this.options.forbiddenClaims || []), ...claims.flat()]; return this; }
  algorithms(...algorithms) { this.options.algorithms = algorithms.flat(); return this; }
  clockTolerance(value) { this.options.clockTolerance = value; return this; }
  maxAge(value) { this.options.maxAge = value; return this; }
  using(key) { this.key = key; return this; }
  revocation(manager) { this.options.revocationManager = manager; return this; }
  context(values = {}) { Object.assign(this.options, values); return this; }
  complete(value = true) { this.options.returnMetadata = value; return this; }
  async verify(options = {}) { return await this.runtime.verify(this.token, { ...this.options, ...options, key: options.key ?? this.key }); }
  async safe(options = {}) { return await this.runtime.verifySafe(this.token, { ...this.options, ...options, key: options.key ?? this.key }); }
}

export default VerificationBuilder;
