"use strict";

const EventEmitter = require("events");

class CircuitBreaker extends EventEmitter {
    constructor(opts = {}) {
        super();
        this.failures = 0;
        this.state = "closed";
        this.openedAt = 0;
        this.failureThreshold = opts.failureThreshold || 5;
        this.cooldownMs = opts.cooldownMs || 20_000;
    }
    recordSuccess() {
        if (this.state !== "closed") {
            this.state = "closed";
            this.emit("circuit-closed");
        }
        this.failures = 0;
    }
    recordFailure() {
        this.failures += 1;
        if (this.state === "closed" && this.failures >= this.failureThreshold) {
            this.state = "open";
            this.openedAt = Date.now();
            this.emit("circuit-open");
        }
    }
    isAllowingRequests() {
        if (this.state === "closed") return true;
        if (this.state === "open") {
            if (Date.now() - this.openedAt >= this.cooldownMs) {
                this.state = "half-open";
                this.emit("circuit-half-open");
                return true; // allow a probe
            }
            return false;
        }
        if (this.state === "half-open") return true;
        return true;
    }
}

module.exports = { CircuitBreaker };


