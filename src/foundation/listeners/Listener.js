"use strict";

export class Listener {
    /**
     * Handle the event.
     * Must be implemented by subclasses.
     */
    async handle(event) {
        throw new Error("Listener.handle() must be implemented");
    }
}
