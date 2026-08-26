"use strict";
export class ChatStore {
    constructor() {
        this.messages = new Map();
        this.connection = "idle";
        this.listeners = new Set();
    }
    upsert(message) {
        if (message?.id) this.messages.set(message.id, Object.freeze({ ...message }));
        this.notify();
        return message;
    }
    setConnection(state) {
        this.connection = String(state);
        this.notify();
    }
    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    notify() {
        const snapshot = this.snapshot();
        for (const listener of this.listeners) listener(snapshot);
    }
    snapshot() {
        return Object.freeze({ connection: this.connection, messages: [...this.messages.values()] });
    }
}
export default ChatStore;
