'use strict';

// app/Events/UserSignOffVents.js

import { Event } from '#events/Event.js';

/**
 * Example dispatch:
 *   const events = app.resolve('events');
 *   events.dispatch(new UserSignOffVents({ foo: 'bar' }));
 */
export class UserSignOffVents extends Event {
  static eventName = "user:sign:off:vents";

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }
}
