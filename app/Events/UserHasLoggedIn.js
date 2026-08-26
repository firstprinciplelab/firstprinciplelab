'use strict';

// app/Events/UserHasLoggedIn.js

import { Event } from '#events/Event.js';

export class UserHasLoggedIn extends Event {
  // Used when dispatching an event object:
  // events.dispatch(new UserHasLoggedIn(...))
  static eventName = 'user:has:logged:in';

  constructor(payload = {}) {
    super(payload);
  }
}

export default UserHasLoggedIn;
