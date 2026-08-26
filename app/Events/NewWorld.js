'use strict';

// app/Events/NewWorld.js

import { Event } from '#events/Event.js';

/**
 * Example dispatch:
 *   const events = app.resolve('events');
 *   events.dispatch(new NewWorld({ foo: 'bar' }));
 */
export class NewWorld extends Event {
  static eventName = "new:world";

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }
}
