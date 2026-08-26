'use strict';

export default class UserProfileCacheInvalidated {
  static name = 'cache:user-profile:invalidated';
  constructor(payload = {}) {
    this.payload = Object.freeze({ ...payload });
    this.occurredAt = new Date().toISOString();
    Object.freeze(this);
  }
}
