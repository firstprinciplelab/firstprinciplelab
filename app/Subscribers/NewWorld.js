'use strict';

// app/Subscribers/NewWorld.js

/**
 * Event subscriber scaffold.
 *
 * Enable in config/events.js:
 *   export default {
 *     subscribers: [
 *       '#app/Subscribers/NewWorld.js',
 *     ],
 *   }
 *
 * Your EventServiceProvider calls subscribe(events) if present.
 */
export default class NewWorld {
  constructor(app) {
    this.app = app;
  }

  async subscribe(events) {
    // Exact event:
    // events.on('user:registered', (event) => this.onUserRegistered(event));

    // Pattern (glob) listener:
    // events.onPattern('user:**', (eventName, payload) => this.onAnyUserEvent(eventName, payload));

    // Catch-all:
    // events.onAny((eventName, ...args) => this.onAny(eventName, ...args));
  }

  onUserRegistered(event) {
    // ...
  }

  onAnyUserEvent(eventName, payload) {
    // ...
  }

  onAny(eventName, ...args) {
    // ...
  }
}
