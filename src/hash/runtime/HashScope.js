'use strict';

export class HashScope {
  constructor(manager, options = {}) {
    this.manager = manager;
    this.options = Object.freeze({ ...options });
  }

  profile(name) { return this._with({ profile: name }); }
  driver(name) { return this._with({ algorithm: name }); }
  forTenant(tenantId) { return this._with({ tenantId }); }
  tenant(tenantId) { return this.forTenant(tenantId); }
  deadline(deadlineMs) { return this._with({ deadlineMs }); }
  signal(signal) { return this._with({ signal }); }
  priority(priority) { return this._with({ priority }); }
  compatibility(value = 'auto') { return this._with({ compatibility: value }); }

  password() { return this.manager.passwordBuilder(this.options); }
  digest(source, options = {}) { return this.manager.digestBuilder(source, { ...this.options, ...options }); }
  mac(key, data, options = {}) { return this.manager.macBuilder(key, data, { ...this.options, ...options }); }

  make(password, options = {}) { return this.manager.make(password, { ...this.options, ...options }); }
  hash(password, options = {}) { return this.make(password, options); }
  check(password, storedHash, options = {}) { return this.manager.check(password, storedHash, { ...this.options, ...options }); }
  verify(password, storedHash, options = {}) { return this.manager.verify(password, storedHash, { ...this.options, ...options }); }
  verifyAndUpgrade(password, storedHash, options = {}) { return this.manager.verifyAndUpgrade(password, storedHash, { ...this.options, ...options }); }
  sum(data, options = {}) { return this.manager.sum(data, { ...this.options, ...options }); }
  sumStream(stream, options = {}) { return this.manager.sumStream(stream, { ...this.options, ...options }); }
  sumFile(path, options = {}) { return this.manager.sumFile(path, { ...this.options, ...options }); }
  hmacSign(key, data, options = {}) { return this.manager.hmacSign(key, data, { ...this.options, ...options }); }
  hmacVerify(key, data, mac, options = {}) { return this.manager.hmacVerify(key, data, mac, { ...this.options, ...options }); }

  _with(extra) { return new HashScope(this.manager, { ...this.options, ...extra }); }
}

export default HashScope;
