"use strict";

export const Broadcastable = (Base) => class extends Base {
    shouldBroadcast() {
        return true;
    }

    broadcastChannel() {
        return "global";
    }

    broadcastAs() {
        return this.constructor.name;
    }
};
