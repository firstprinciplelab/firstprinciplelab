'use strict';

import { Event } from '#events/Event.js';

export default class LoggedIn extends Event {
    static eventName = 'logged:in';

    constructor(payload = {}) {
        super(payload);
    }

    shouldBroadcast() {
        return false;
    }

    broadcastAs() {
        return LoggedIn.eventName;
    }
}
