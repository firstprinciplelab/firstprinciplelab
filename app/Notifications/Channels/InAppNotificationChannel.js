'use strict';

import DeliveryResult from '../Contracts/DeliveryResult.js';

export class InAppNotificationChannel {
  constructor(options = {}) {
    this.name = 'in-app';
    this.repository = options.repository;
    if (!this.repository) throw new TypeError('InAppNotificationChannel requires a notification repository.');
  }

  async deliver(context) {
    const notification = await this.repository.transaction(async (repository) => {
      const stored = await repository.createNotification(context.notification);
      await repository.appendDelivery(context.delivery({
        channel: this.name,
        status: 'DELIVERED',
        messageId: stored.id,
      }));
      return stored;
    });
    return new DeliveryResult({ channel: this.name, status: 'DELIVERED', messageId: notification.id, required: context.required });
  }

  diagnostics() { return { name: this.name, bound: true, durable: true }; }
}

export default InAppNotificationChannel;
