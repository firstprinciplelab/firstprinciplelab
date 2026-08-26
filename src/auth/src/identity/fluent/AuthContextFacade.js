'use strict';

export class AuthContextFacade {
  constructor(auth, context = {}) { this.auth = auth; this.context = context || {}; this.guardName = null; }
  via(guard) { this.guardName = guard; return this; }
  guard() { return this.auth.guard(this.guardName, this.context); }
  user() { return this.auth.user(this.context, this.guardName); }
  id() { return this.auth.id(this.context, this.guardName); }
  check() { return this.auth.check(this.context, this.guardName); }
  guest() { return this.auth.guest(this.context, this.guardName); }
  principal() { return this.auth.principal(this.context, this.guardName); }
  result() { return this.auth.result(this.context, this.guardName); }
  assurance() { return this.auth.assurance(this.context, this.guardName); }
  can(ability, ...args) { return this.auth.can(this.context, ability, ...args); }
  authorize(ability, ...args) { return this.auth.authorize(this.context, ability, ...args); }
  snapshot(options = {}) { return this.auth.snapshot(this.context, { guard: this.guardName, ...options }); }
  login(user, options = {}) { return this.auth.login(this.context, user, { guard: this.guardName, ...options }); }
  logout() { return this.auth.logout(this.context, this.guardName); }
}
export default AuthContextFacade;
