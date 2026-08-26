'use strict';

export class AuthChallengeBuilder {
  constructor(auth, type = 'step-up') { this.auth = auth; this.type = String(type); this.subject = null; this.options = { methods: [] }; }
  for(user) { this.subject = user; return this; }
  via(...methods) { this.options.methods = methods.flat().map(String); return this; }
  assurance(value) { this.options.requiredAssurance = value; return this; }
  expiresIn(value) { this.options.ttl = value; return this; }
  tenant(value) { this.options.tenantId = value; return this; }
  guard(value) { this.options.guard = value; return this; }
  context(value) { this.options.context = value || {}; return this; }
  async issue() { const subjectId = this.subject?.getAuthIdentifier?.() ?? this.subject?.id ?? this.subject?._id ?? this.subject; return await this.auth.identity().challenges.issue(this.type, subjectId, this.options); }
  async consume(token) { return await this.auth.identity().challenges.consume(this.type, token, this.options); }
}
export default AuthChallengeBuilder;
