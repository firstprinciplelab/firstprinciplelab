'use strict';

import { Event } from '#events/Event.js';

export default class UserSignOffVent extends Event {
    static eventName = 'user:sign:off:vent';

    constructor(payload = {}) {
        super(payload);
    }

    shouldBroadcast() {
        return false;
    }

    broadcastAs() {
        return UserSignOffVent.eventName;
    }
}
