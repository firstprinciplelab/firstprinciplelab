'use strict';

import DeliveryResult from '../Contracts/DeliveryResult.js';
import { NotificationDeliveryError, NotificationPermanentDeliveryError } from '../Errors/NotificationErrors.js';

export class MailNotificationChannel {
  constructor(options = {}) {
    this.name = 'mail';
    this.mail = options.mail || null;
    this.from = options.from || null;
    this.enabled = options.enabled === true;
    this.required = options.required === true;
  }

  async deliver(context) {
    if (!this.enabled) {
      if (this.required || context.required) throw new NotificationPermanentDeliveryError('Required notification mail delivery is disabled.', { code: 'NOTIFICATION_MAIL_DISABLED' });
      return new DeliveryResult({ channel: this.name, status: 'SKIPPED', skipped: true, required: false, details: { reason: 'mail-disabled' } });
    }
    if (!context.recipient.email) {
      if (this.required || context.required) throw new NotificationPermanentDeliveryError('Required notification recipient has no email address.', { code: 'NOTIFICATION_RECIPIENT_EMAIL_UNAVAILABLE' });
      return new DeliveryResult({ channel: this.name, status: 'SKIPPED', skipped: true, required: false, details: { reason: 'recipient-email-unavailable' } });
    }
    if (!this.mail) {
      if (this.required || context.required) throw new NotificationDeliveryError('RawNode Mail is not bound.', { code: 'NOTIFICATION_MAIL_UNBOUND' });
      return new DeliveryResult({ channel: this.name, status: 'SKIPPED', skipped: true, required: false, details: { reason: 'mail-unbound' } });
    }

    const email = context.plan.email || {};
    const message = {
      to: context.recipient.email,
      from: this.from || undefined,
      subject: String(email.subject || context.plan.title),
      text: String(email.text || 'A First Principle Lab item requires attention. Sign in to the workspace to continue.'),
      idempotencyKey: context.deliveryKey,
      metadata: {
        category: context.plan.category,
        notificationId: context.notification.id,
      },
    };

    try {
      let result;
      if (typeof this.mail.send === 'function') result = await this.mail.send(message, { idempotencyKey: context.deliveryKey });
      else if (typeof this.mail.sendMessage === 'function') result = await this.mail.sendMessage(message, { idempotencyKey: context.deliveryKey });
      else throw new NotificationPermanentDeliveryError('RawNode Mail does not expose send() or sendMessage().', { code: 'NOTIFICATION_MAIL_API_UNAVAILABLE' });
      const messageId = result?.messageId || result?.id || result?.result?.messageId || null;
      return new DeliveryResult({ channel: this.name, status: 'DELIVERED', messageId, required: context.required });
    } catch (error) {
      if (error instanceof NotificationPermanentDeliveryError) throw error;
      throw new NotificationDeliveryError('Notification email delivery failed.', { cause: error, code: error?.code || 'NOTIFICATION_MAIL_FAILED', retryable: isRetryable(error) });
    }
  }

  diagnostics() { return { name: this.name, enabled: this.enabled, required: this.required, bound: Boolean(this.mail), durable: false }; }
}

function isRetryable(error) {
  if (error?.retryable === false) return false;
  const status = Number(error?.status || error?.statusCode || 0);
  if (status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status)) return false;
  return true;
}

export default MailNotificationChannel;
