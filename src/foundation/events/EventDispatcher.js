

import { EventEmitter } from 'node:events';

/**
 * A simple wrapper around Node's EventEmitter to act as our
 * central application event bus.
 */
export class EventDispatcher {
    constructor() {
        this.emitter = new EventEmitter();
        // Allow many listeners for any given event
        this.emitter.setMaxListeners(0);
    }

    /**
     * Register an event listener.
     * @param {string} event - The name of the event (e.g., 'user:created').
     * @param {Function} listener - The callback function to execute.
     */
    on(event, listener) {
        this.emitter.on(event, listener);
    }

    /**
     * Dispatch an event.
     * @param {string} event - The name of the event.
     * @param  {...any} args - The payload to pass to the listeners.
     */
    dispatch(event, ...args) {
        this.emitter.emit(event, ...args);
    }
}
