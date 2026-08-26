'use strict';

/**
 * Narrow Auth contract that lets every RawNode guard/provider use the canonical
 * hash runtime while still accepting all previously released password formats.
 */
export class AuthHasherAdapter {
  constructor(manager, options = {}) {
    if (!manager || typeof manager.make !== 'function') throw new TypeError('AuthHasherAdapter requires a Hash manager');
    this.manager = manager;
    this.options = Object.freeze({ ...options });
  }

  make(password, options = {}) { return this.manager.make(password, { ...this.options, ...options }); }
  hash(password, options = {}) { return this.make(password, options); }
  check(password, storedHash, options = {}) { return this.manager.check(password, storedHash, { universal: true, ...this.options, ...options }); }
  verify(password, storedHash, options = {}) { return this.check(password, storedHash, options); }
  verifyDetailed(password, storedHash, options = {}) { return this.manager.verify(password, storedHash, { universal: true, ...this.options, ...options }); }
  needsRehash(storedHash, options = {}) { return this.manager.needsRehash(storedHash, { ...this.options, ...options }); }
  verifyAndUpgrade(password, storedHash, options = {}) { return this.manager.verifyAndUpgrade(password, storedHash, { universal: true, ...this.options, ...options }); }
  secureCompare(left, right) { return this.manager.secureCompare(left, right); }
}

export default AuthHasherAdapter;
