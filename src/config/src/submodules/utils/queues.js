"use strict";
import { err } from "./errors.js";

// moved import for { err }

/**
 * @typedef {Object} IOQueueOptions
 * @property {number} [concurrency=4]
 * @property {number} [maxQueue=1024]
 * @property {(info:{reason:string, key?:string})=>void} [onDrop]
 * @property {(key:any)=>string} [keyFn]
 */

/**
 * Fair, bounded concurrency queue specialized for I/O tasks.
 * @param {IOQueueOptions} opts
 */
function createIOQueue(opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    const concurrency = Number.isInteger(options.concurrency) && options.concurrency > 0 ? options.concurrency : 4;
    const maxQueue = Number.isInteger(options.maxQueue) && options.maxQueue >= 0 ? options.maxQueue : 1024;
    const onDrop = typeof options.onDrop === "function" ? options.onDrop : () => {};
    const keyFn = typeof options.keyFn === "function" ? options.keyFn : null;

    let active = 0;
    /** @type {{fn:Function, resolve:Function, reject:Function, key:null|string}[]} */
    const queue = [];
    const keyed = new Map(); // key -> queued flag

    function _runNext() {
        if (active >= concurrency) return;
        const job = queue.shift();
        if (!job) return;
        if (job.key !== null) keyed.delete(job.key);
        active += 1;
        Promise.resolve()
            .then(() => job.fn())
            .then(
                (res) => job.resolve(res),
                (e) => job.reject(e)
            )
            .finally(() => {
                active -= 1;
                _runNext();
            });
    }

    function add(fn, key) {
        if (typeof fn !== "function") return Promise.reject(err("ERR_QUEUE_TYPE", "createIOQueue.add expects a function"));
        const k = keyFn ? keyFn(key) : key !== undefined ? String(key) : null;

        // Coalesce by key: if same key already queued (not running), drop incoming
        if (k !== null && keyed.has(k) === true) {
            onDrop({ reason: "coalesced", key: k });
            return Promise.reject(err("ERR_QUEUE_COALESCE", "Task coalesced by key", { key: k }));
        }

        if (queue.length >= maxQueue) {
            onDrop({ reason: "maxQueue", key: k || undefined });
            return Promise.reject(err("ERR_QUEUE_FULL", "Queue capacity reached", { maxQueue }));
        }

        return new Promise((resolve, reject) => {
            const job = { fn, resolve, reject, key: k };
            queue.push(job);
            if (k !== null) keyed.set(k, true);
            _runNext();
        });
    }

    function size() {
        return queue.length;
    }
    function pending() {
        return active;
    }
    function clear() {
        queue.length = 0;
        keyed.clear();
    }

    return { add, size, pending, clear };
}

export default { createIOQueue };
export { createIOQueue };


