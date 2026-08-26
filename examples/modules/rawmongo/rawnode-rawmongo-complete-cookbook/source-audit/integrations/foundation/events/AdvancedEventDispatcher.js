import { EventEmitter } from 'node:events';

export class AdvancedEventDispatcher {
    constructor(options = {}) {
        this.emitter = new EventEmitter();
        this.emitter.setMaxListeners(0);

        this.history = new Map();

        // 0 disables replay/history
        this.historyLimit = Math.max(0, Number(options.historyLimit ?? 0));

        this.logEvents = Boolean(options.logEvents ?? false);
        this.logger = options.logger ?? console;
    }

    on(eventName, listener, options = {}) {
        if (options?.prepend) {
            this.emitter.prependListener(eventName, listener);
        } else {
            this.emitter.on(eventName, listener);
        }

        // Replay only for concrete (non-wildcard) event names
        const isWildcard = String(eventName).includes('*');
        if (!isWildcard && options?.replay && this.historyLimit > 0) {
            const pastEvents = this.getHistory(eventName);
            for (const args of pastEvents) {
                try {
                    listener(...args);
                } catch (err) {
                    this._handleListenerError(eventName, err);
                }
            }
        }

        // Return unsubscribe function (nice ergonomics)
        return () => this.off(eventName, listener);
    }

    once(eventName, listener) {
        this.emitter.once(eventName, listener);
        return () => this.off(eventName, listener);
    }

    off(eventName, listener) {
        this.emitter.removeListener(eventName, listener);
        return this;
    }

    /**
     * Subscribe to ALL dispatched events.
     * Listener signature: (eventName, ...args)
     */
    onAny(listener, options = {}) {
        return this.on('*', listener, options);
    }

    onceAny(listener) {
        this.emitter.once('*', listener);
        return () => this.off('*', listener);
    }


    /**
     * Dispatch an event.
     * Supports both String ('user:created') and Class (new UserCreated) styles.
     */
    dispatch(eventOrName, ...args) {
        let eventName = eventOrName;
        let payload = args;

        // 1. Hybrid Support: Handle Class-based Events
        // If the first argument is an object (and not null), we treat it as a Class Event.
        if (typeof eventOrName === 'object' && eventOrName !== null) {
            // Use the Class Name as the Event Name (e.g. 'TestEvent')
            eventName = eventOrName.constructor.name;
            // The object itself becomes the payload
            payload = [eventOrName];
        }

        // --- Standard Logic continues below ---

        this._recordHistory(eventName, payload);

        if (this.logEvents && this.logger?.log) {
            this.logger.log(`[Event] ${eventName}`, ...payload);
        }

        // 2. Dispatch Exact Match
        this._emitSafely(eventName, payload);

        // 3. Dispatch Hierarchical Wildcards
        for (const wildcardEvent of this._computeWildcardEvents(eventName)) {
            this._emitSafely(wildcardEvent, payload);
        }

        // 4. Dispatch Global Wildcard (Bridge)
        this._emitSafely('*', [eventName, ...payload]);

        return true;
    }

    dispatchOLD(eventName, ...args) {
        this._recordHistory(eventName, args);

        if (this.logEvents && this.logger?.log) {
            this.logger.log(`[Event] ${eventName}`, ...args);
        }

        // 1) exact event
        this._emitSafely(eventName, args);

        // 2) hierarchical wildcards: "a:b:c" -> "a:*", "a:b:*"
        for (const wildcardEvent of this._computeWildcardEvents(eventName)) {
            this._emitSafely(wildcardEvent, args);
        }

        // 3) global wildcard "*": listener(eventName, ...args)
        this._emitSafely('*', [eventName, ...args]);

        return true;
    }

    /**
     * Async variant: runs all listeners and waits for them (settled).
     * Useful when you *need* to await side-effects (rare on hot paths).
     */
    async dispatchAsync(eventName, ...args) {
        this._recordHistory(eventName, args);

        const tasks = [];

        const pushTasksFor = (evt, callArgs) => {
            const listeners = this.emitter.listeners(evt);
            for (const fn of listeners) {
                tasks.push(
                    Promise.resolve()
                        .then(() => fn.apply(this.emitter, callArgs))
                );
            }
        };

        pushTasksFor(eventName, args);
        for (const wildcardEvent of this._computeWildcardEvents(eventName)) {
            pushTasksFor(wildcardEvent, args);
        }
        pushTasksFor('*', [eventName, ...args]);

        const results = await Promise.allSettled(tasks);
        for (const r of results) {
            if (r.status === 'rejected') {
                this._handleListenerError(eventName, r.reason);
            }
        }
        return results;
    }

    dispatchDeferred(eventName, ...args) {
        queueMicrotask(() => {
            try {
                this.dispatch(eventName, ...args);
            } catch (err) {
                this._handleListenerError(eventName, err);
            }
        });
    }

    getHistory(eventName) {
        return this.history.get(eventName) || [];
    }

    clearHistory(eventName = null) {
        if (eventName) {
            this.history.delete(eventName);
        } else {
            this.history.clear();
        }
    }

    _recordHistory(eventName, args) {
        if (this.historyLimit <= 0) return;

        if (!this.history.has(eventName)) {
            this.history.set(eventName, []);
        }

        const eventHistory = this.history.get(eventName);
        eventHistory.push(args);

        if (eventHistory.length > this.historyLimit) {
            eventHistory.shift();
        }
    }

    _computeWildcardEvents(eventName) {
        const parts = String(eventName).split(':').filter(Boolean);
        if (parts.length <= 1) return [];

        const out = [];
        for (let i = 1; i < parts.length; i++) {
            out.push(`${parts.slice(0, i).join(':')}:*`);
        }
        return out;
    }

    _emitSafely(eventKey, callArgs) {
        const listeners = this.emitter.listeners(eventKey);

        for (const fn of listeners) {
            try {
                fn.apply(this.emitter, callArgs);
            } catch (err) {
                // Prevent infinite recursion if internal error listeners also throw
                if (eventKey !== 'internal:error') {
                    this._handleListenerError(eventKey, err);
                    try {
                        this.emitter.emit('internal:error', { event: eventKey, error: err });
                    } catch (_) {}
                }
            }
        }
    }

    _handleListenerError(eventName, err) {
        if (this.logger?.error) {
            this.logger.error(`[Event] listener error on "${eventName}"`, err);
        }
    }
}
