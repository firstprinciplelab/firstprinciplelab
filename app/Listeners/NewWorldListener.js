'use strict';

// app/Listeners/NewWorldListener.js

/**
 * Listener classes are loaded by EventServiceProvider from config/events.js.
 *
 * Example config entry:
 *   listeners: {
 *     'user:registered': ['@listeners/NewWorldListener'],
 *   }
 */
export default class NewWorldListener {
  constructor(app) {
    this.app = app;
  }

  async handle(event, ...args) {
    // If you dispatch Event objects:
    //   events.dispatch(new SomeEvent({ ... }))
    // your listener receives (eventObject)
    //
    // For pattern listeners ("user:**"), you may receive:
    //   (eventName, eventObject, ...args)

    // console.log('[NewWorldListener]', event, args);
  }
}
