'use strict';

import DeliveryResult from '../Contracts/DeliveryResult.js';

export class EventNotificationChannel {
  constructor(options = {}) {
    this.name = 'events';
    this.events = options.events || null;
  }

  async deliver(context) {
    if (!this.events) return new DeliveryResult({ channel: this.name, status: 'SKIPPED', skipped: true, required: context.required, details: { reason: 'events-unbound' } });
    const payload = {
      notification: context.notification.toJSON?.() || context.notification,
      recipient: {
        accountId: context.recipient.accountId,
        organizationId: context.recipient.organizationId,
      },
    };
    if (typeof this.events.dispatch === 'function') await this.events.dispatch('notification:delivered', payload);
    else if (typeof this.events.emit === 'function') this.events.emit('notification:delivered', payload);
    else return new DeliveryResult({ channel: this.name, status: 'SKIPPED', skipped: true, required: context.required, details: { reason: 'events-api-unavailable' } });
    return new DeliveryResult({ channel: this.name, status: 'DELIVERED', required: context.required });
  }

  diagnostics() { return { name: this.name, bound: Boolean(this.events), durable: false }; }
}

export default EventNotificationChannel;
