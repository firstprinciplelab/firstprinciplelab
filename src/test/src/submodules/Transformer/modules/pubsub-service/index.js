// pub-sub.service.js
const EventEmitter = require("events");

class PubSubService extends EventEmitter {
    constructor(options = {}, logger = console) {
        super();
        this.logger = logger;
        this.config = {
            enableHistory: options.enableHistory !== undefined ? options.enableHistory : true,
            historyLimit: options.historyLimit || 100, // Max items per history list
            // Default for new listeners: should they receive history if available?
            defaultReplayHistory: options.defaultReplayHistory !== undefined ? options.defaultReplayHistory : true,
        };

        this.eventHistory = new Map();
        this.channelHistory = new Map();
        this.eventThrottleTimers = new Map(); // Assuming throttleEvent is still a desired method

        this.historyLimit = options.historyLimit || 100; // Max items per history
        this.overrideMaxListeners = options.overrideMaxListeners === undefined ? true : options.overrideMaxListeners;
        if (this.overrideMaxListeners) {
            this.setMaxListeners(options.maxListeners || Infinity); // Default to Infinity if overriding
        }

        this.eventThrottleTimers = new Map();

        if (this.config.enableHistory) {
            // this.logger.info(`PubSubService history enabled. Limit per event/channel: ${this.config.historyLimit}. Default replay: ${this.config.defaultReplayHistory}.`);
        } else {
            // this.logger.info("PubSubService history is disabled.");
        }
    }

    _storeHistory(historyMap, key, data, shouldRecordThisSpecificEvent) {
        if (!this.config.enableHistory || !shouldRecordThisSpecificEvent) {
            if (!this.config.enableHistory) this.logger.debug(`History globally disabled, not storing for '${key}'.`);
            if (!shouldRecordThisSpecificEvent) this.logger.debug(`History recording skipped for this specific emission of '${key}'.`);
            return;
        }

        if (!historyMap.has(key)) {
            historyMap.set(key, []);
        }
        const historyArray = historyMap.get(key);
        historyArray.push(data);

        if (historyArray.length > this.config.historyLimit) {
            historyArray.shift();
        }
        this.logger.info(`Stored history for '${key}'. Current size: ${historyArray.length}/${this.config.historyLimit}`);
    }

    /**
     * Subscribes a listener to an event.
     * @param {string} eventName The name of the event.
     * @param {Function} listener The callback function.
     * @param {object} [options={}] Options for this subscription.
     * @param {boolean} [options.replayHistory] Whether to replay history for this listener. Defaults to `this.config.defaultReplayHistory`.
     */
    on(eventName, listener, options = {}) {
        // Note: standard 'on' doesn't take options. This is an extension.
        super.on(eventName, listener);
        this.logger.info(`Listener registered for event: '${eventName}'`);
        const shouldReplay = options.replayHistory !== undefined ? options.replayHistory : this.config.defaultReplayHistory;

        if (this.config.enableHistory && shouldReplay && this.eventHistory.has(eventName)) {
            this.logger.info(`Replaying event history for '${eventName}' to new listener.`);
            this.eventHistory.get(eventName).forEach((eventData) => {
                try {
                    listener(eventData);
                } catch (e) {
                    this.logger.error(`Error in listener during event history replay for '${eventName}': ${e.message}`);
                }
            });
        }
        return this;
    }

    /**
     * Emits an event and conditionally stores it in history.
     * @param {string} eventName The name of the event.
     * @param {any} data The data to emit.
     * @param {object} [options={}] Options for this emission.
     * @param {boolean} [options.recordHistory=true] Whether to record this specific event in history (if global history is enabled).
     */
    emitAndStore(eventName, data, options = {}) {
        const recordThisEvent = options.recordHistory !== undefined ? options.recordHistory : true;
        this.logger.info(`Emitting event: '${eventName}'`, { data, recordHistory: recordThisEvent && this.config.enableHistory });
        this.emit(eventName, data);
        this._storeHistory(this.eventHistory, eventName, data, recordThisEvent);
    }

    message(data, messageName = "message", options = {}) {
        // Pass through options
        this.emitAndStore(messageName, data, options);
    }

    performAction(data, actionPerformedName = "actionPerformed", options = {}) {
        // Pass through options
        this.emitAndStore(actionPerformedName, data, options);
    }

    /**
     * Publishes data to a channel and conditionally stores it in history.
     * @param {string} channel The name of the channel.
     * @param {any} data The data to publish.
     * @param {object} [options={}] Options for this publication.
     * @param {boolean} [options.recordHistory=true] Whether to record this specific publication in history (if global history is enabled).
     */
    publish(channel, data, options = {}) {
        const recordThisEvent = options.recordHistory !== undefined ? options.recordHistory : true;
        this.logger.info(`Publishing to channel '${channel}'`, { data, recordHistory: recordThisEvent && this.config.enableHistory });
        this.emit(channel, data);
        this._storeHistory(this.channelHistory, channel, data, recordThisEvent);
    }

    /**
     * Subscribes a listener to a channel.
     * @param {string} channel The name of the channel.
     * @param {Function} listener The callback function, will receive (channel, data).
     * @param {object} [options={}] Options for this subscription.
     * @param {boolean} [options.replayHistory] Whether to replay history for this listener. Defaults to `this.config.defaultReplayHistory`.
     * @returns {object} An object with an `unsubscribe` method.
     */
    subscribe(channel, listener, options = {}) {
        const wrappedListener = (data) => {
            try {
                listener(channel, data);
            } catch (e) {
                this.logger.error(`Error in channel subscriber for '${channel}': ${e.message}`);
            }
        };
        // Use super.on to avoid our overridden 'on' logic if not desired for the internal wrapping
        super.on(channel, wrappedListener);
        this.logger.info(`Subscriber registered for channel: '${channel}'`);
        const shouldReplay = options.replayHistory !== undefined ? options.replayHistory : this.config.defaultReplayHistory;

        if (this.config.enableHistory && shouldReplay && this.channelHistory.has(channel)) {
            this.logger.info(`Replaying channel history for '${channel}' to new subscriber.`);
            this.channelHistory.get(channel).forEach((eventData) => {
                try {
                    listener(channel, eventData);
                } catch (e) {
                    this.logger.error(`Error in subscriber during channel history replay for '${channel}': ${e.message}`);
                }
            });
        }
        return {
            unsubscribe: () => {
                super.removeListener(channel, wrappedListener);
                this.logger.info(`Unsubscribed from channel '${channel}'.`);
            },
        };
    }

    throttleEvent(eventName, delay, listener) {
        const throttledListener = (...args) => {
            if (this.eventThrottleTimers.has(eventName)) return;

            try {
                listener(...args);
            } catch (e) {
                this.logger.error(`Error in throttled listener for ${eventName}: ${e.message}`);
            }

            this.eventThrottleTimers.set(
                eventName,
                setTimeout(() => {
                    this.eventThrottleTimers.delete(eventName);
                    this.logger.info(`Throttle timer cleared for event: ${eventName}`);
                }, delay)
            );
        };
        // Use the overridden 'on' if history replay is desired for throttled events too
        return this.on(eventName, throttledListener);
    }

    // removeDuplicateListeners methods would need careful review.
    // Native EventEmitter doesn't typically need this if listeners are managed correctly.
    // If they are still needed, they'd operate on super.rawListeners(event)
}

module.exports = PubSubService;
