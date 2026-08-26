"use strict";

export class EventRegistry {
    constructor() {
        this.map = new Map(); // eventName -> [ListenerClass]
    }

  listen(eventName, handler, priority = 10) {
    const arr = this.map.get(eventName) || [];
    arr.push({ handler, priority });
    arr.sort((a, b) => a.priority - b.priority);
    this.map.set(eventName, arr);
}


    getListeners(eventName) {
        return this.map.get(eventName) || [];
    }


    // ADD THIS (do not remove existing logic)

registerSubscriber(SubscriberClass) {
    const map = SubscriberClass.getSubscribedEvents?.();
    if (!map) return;

    const priority = SubscriberClass.priority ?? 10;

for (const [event, method] of Object.entries(map)) {
    this.listen(
        event,
        { subscriber: SubscriberClass, method },
        priority
    );
}

}
}
