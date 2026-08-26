'use strict';

import { Event } from '#events/Event.js';

export default class BillingOrderPaidd extends Event {
    static eventName = 'billing:order:paidd';

    constructor(payload = {}) {
        super(payload);
    }

    shouldBroadcast() {
        return false;
    }

    broadcastAs() {
        return BillingOrderPaidd.eventName;
    }
}
