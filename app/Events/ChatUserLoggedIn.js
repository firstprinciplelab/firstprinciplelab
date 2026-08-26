'use strict';

// app/Events/ChatUserLoggedIn.js

import { Event } from '#events/Event.js';

export default class ChatUserLoggedIn extends Event {
  static eventName = 'chat:user:logged:in';

  constructor(payload = {}) {
    super(payload);
  }
}
