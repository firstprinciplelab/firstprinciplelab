"use strict";

const EventEmitter = require("events");

class InMemoryQueue extends EventEmitter {
    constructor(opts = {}) {
        super();
        this.q = [];
        this.concurrency = opts.concurrency || 4;
        this.inFlight = 0;
        this.closed = false;
    }
    enqueue(fn, meta = {}) {
        if (this.closed === true) throw new Error("Queue is closed");
        return new Promise((resolve, reject) => {
            this.q.push({ fn, resolve, reject, meta });
            this.emit("queued", meta);
            this._pump();
        });
    }
    _pump() {
        if (this.inFlight >= this.concurrency) return;
        const item = this.q.shift();
        if (!item) return;
        this.inFlight += 1;
        Promise.resolve()
            .then(item.fn)
            .then((res) => {
                this.inFlight -= 1;
                item.resolve(res);
                this._pump();
            })
            .catch((err) => {
                this.inFlight -= 1;
                item.reject(err);
                this._pump();
            });
    }
    async close() {
        this.closed = true;
        // drain
        while (this.q.length > 0 || this.inFlight > 0) {
            await new Promise((r) => setTimeout(r, 25));
        }
    }
}

module.exports = { InMemoryQueue };


