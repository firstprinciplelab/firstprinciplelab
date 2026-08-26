'use strict';

import { Event } from '#events/Event.js';

export default class UserHasLoggedInAndOut extends Event {
    static eventName = 'user:has:logged:in:and:out';

    constructor(payload = {}) {
        super(payload);
    }

    shouldBroadcast() {
        return false;
    }

    broadcastAs() {
        return UserHasLoggedInAndOut.eventName;
    }
}
