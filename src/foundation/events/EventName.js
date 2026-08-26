"use strict";

const RESERVED_PREFIXES = ["internal", "http", "tcp", "udp", "ws", "redis"];

export function validateEventName(name) {
    if (typeof name !== "string") {
        throw new TypeError("Event name must be a string");
    }

    const [domain] = name.split(":");

    if (!domain || !name.includes(":")) {
        throw new Error(`Invalid event name '${name}'`);
    }

    if (RESERVED_PREFIXES.includes(domain)) {
        throw new Error(`Event namespace '${domain}' is reserved`);
    }

    return true;
}
