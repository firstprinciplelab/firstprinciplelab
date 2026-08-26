"use strict";

export class Event {
    constructor(payload = {}) {
        this.payload = payload;
        this.timestamp = Date.now();
    }

    /**
     * Override to define broadcast behavior
     */
    shouldBroadcast() {
        return false;
    }

    /**
     * Optional: channel name for Redis / WS
     */
    broadcastAs() {
        return this.constructor.name;
    }
}
