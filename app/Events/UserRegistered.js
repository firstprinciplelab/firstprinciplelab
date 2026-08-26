'use strict';

import { Event } from '#events/Event.js';

/**
 * Class-based event:
 * - Dispatch via: events.dispatch(new UserRegistered(user))
 * - Name is resolved from: constructor.eventName
 */
export default class UserRegistered extends Event {
  static eventName = 'user:registered';

  constructor(user) {
    super({ userId: user?.id ?? user?._id ?? null });

    // keep the full object if you want it downstream
    this.user = user;
  }

  // Optional: enable broadcasting semantics if you use RedisEventBridge / WS broadcasting
  shouldBroadcast() {
    return false;
  }

  broadcastAs() {
    return UserRegistered.eventName;
  }
}
