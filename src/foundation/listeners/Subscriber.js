"use strict";

export class Subscriber {
    /**
     * Must return an object:
     * { "event:name": "methodName" }
     */
    static getSubscribedEvents() {
        return {};
    }
}
