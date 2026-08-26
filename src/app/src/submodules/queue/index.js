'use strict';

// src/submodules/queue/index.js

import { EventEmitter } from "node:events";

class TaskQueue extends EventEmitter {
    constructor(worker, concurrency = 1) {
        super();
        this.worker = worker;
        this.concurrency = concurrency;
        this.active = 0;
        this.queue = [];
        this.paused = false;
    }

    push(task) {
        this.queue.push(task);
        this._process();
    }

    _process() {
        if (this.paused || this.active >= this.concurrency || this.queue.length === 0) {
            if (this.queue.length === 0 && this.active === 0) this.emit('drain');
            return;
        }

        const task = this.queue.shift();
        this.active++;

        setImmediate(() => {
            try {
                const result = this.worker(task);
                if (result && typeof result.then === 'function') {
                    result.then(() => {
                        this.active--;
                        this._process();
                    }).catch((err) => {
                        this.emit('error', err, task);
                        this.active--;
                        this._process();
                    });
                } else {
                    this.active--;
                    this._process();
                }
            } catch (err) {
                this.emit('error', err, task);
                this.active--;
                this._process();
            }
        });
    }
}

export default TaskQueue;
