'use strict';

// app/Observers/UserObserver.js

/**
 * Model / Domain Observer.
 *
 * Observers react to lifecycle events and domain changes.
 *
 * Typical use cases:
 *  - audit logging
 *  - cache invalidation
 *  - side effects (events, notifications)
 *
 * Example registration:
 *   UserModel.observe(new UserObserver(app))
 */
export default class UserObserver {
  constructor(app) {
    this.app = app;
  }

  /**
   * Called before a record is created.
   */
  async creating(model) {
    // ...
  }

  /**
   * Called after a record is created.
   */
  async created(model) {
    // ...
  }

  /**
   * Called before a record is updated.
   */
  async updating(model) {
    // ...
  }

  /**
   * Called after a record is updated.
   */
  async updated(model) {
    // ...
  }

  /**
   * Called before a record is deleted.
   */
  async deleting(model) {
    // ...
  }

  /**
   * Called after a record is deleted.
   */
  async deleted(model) {
    // ...
  }
}
