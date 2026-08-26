'use strict';

export class PasswordBuilder {
  constructor(service, options = {}) {
    this.service = service;
    this.options = Object.freeze({ ...options });
  }

  profile(value) { return this._with({ profile: value }); }
  driver(value) { return this._with({ algorithm: value }); }
  algorithm(value) { return this.driver(value); }
  tenant(value) { return this._with({ tenantId: value }); }
  pepper(value, keyId) { return this._with({ pepper: value, pepperKeyId: keyId }); }
  pepperKey(value) { return this._with({ pepperKeyId: value }); }
  params(value) { return this._with({ params: { ...(this.options.params || {}), ...(value || {}) } }); }
  deadline(value) { return this._with({ deadlineMs: value }); }
  queueTimeout(value) { return this._with({ queueTimeoutMs: value }); }
  priority(value) { return this._with({ priority: value }); }
  execution(value) { return this._with({ executionMode: value }); }
  signal(value) { return this._with({ signal: value }); }
  compatibility(value = 'auto') { return this._with({ compatibility: value }); }
  legacy(value = true) { return this._with({ allowLegacy: value }); }

  make(password) { return this.service.hash(password, this.options); }
  hash(password) { return this.make(password); }
  verify(password, storedHash) { return this.service.verify(password, storedHash, this.options); }
  check(password, storedHash) { return this.service.check(password, storedHash, this.options); }
  upgrade(password, storedHash) { return this.service.verifyAndUpgrade(password, storedHash, this.options); }
  needsRehash(storedHash) { return this.service.needsRehash(storedHash, this.options); }
  explain(storedHash) { return this.service.explainNeedsRehash(storedHash, this.options); }

  _with(extra) {
    return new PasswordBuilder(this.service, { ...this.options, ...extra });
  }
}

export default PasswordBuilder;
