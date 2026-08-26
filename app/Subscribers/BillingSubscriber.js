'use strict';

export default class BillingSubscriber {
    /**
     * Return an object mapping events to handler methods.
     *
     * Example:
     * {
     *   'user:registered': 'onUserRegistered',
     *   'user:deleted': 'onUserDeleted'
     * }
     */
    static getSubscribedEvents() {
        return {};
    }

    // Example handler:
    // async onUserRegistered(event) {
    //     // Handle event
    // }
}
