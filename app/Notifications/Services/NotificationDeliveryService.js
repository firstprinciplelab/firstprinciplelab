'use strict';

import NotificationRecord from '../Contracts/NotificationRecord.js';
import { NotificationDeliveryError } from '../Errors/NotificationErrors.js';
import { deepFreeze, deterministicId, nowIso, safeError, uniqueStrings } from '../Support/canonical.js';

export class NotificationDeliveryService {
  constructor(options = {}) {
    this.repository = options.repository;
    this.policies = options.policies;
    this.recipients = options.recipients;
    this.channels = options.channels;
    this.clock = options.clock || Date;
    this.config = options.config || {};
  }

  async handle(message) {
    const plan = await this.policies.plan(message, { service: this });
    if (!plan) return deepFreeze({ status: 'IGNORED', reason: 'no-policy', deliveries: [] });

    const recipients = await this.recipients.resolve(plan.selectors, {
      organizationId: message.organizationId,
    });
    if (!recipients.length) return deepFreeze({ status: 'SUPPRESSED', reason: 'no-authorized-recipient', deliveries: [] });

    const deliveries = [];
    const requiredFailures = [];
    for (const recipient of recipients) {
      const preferences = await this.preferencesFor(recipient);
      const requested = uniqueStrings([...plan.requiredChannels, ...plan.optionalChannels]);
      for (const channelName of requested) {
        const required = plan.requiredChannels.includes(channelName);
        if (!this.channelEnabled(channelName, preferences, required)) {
          deliveries.push({ channel: channelName, recipient: recipient.accountId, status: 'SKIPPED', reason: 'preference-or-config' });
          continue;
        }
        const channel = this.channels.get(channelName);
        if (!channel) {
          const failure = new NotificationDeliveryError(`Notification channel '${channelName}' is unavailable.`, { retryable: required });
          if (required) requiredFailures.push(failure);
          deliveries.push({ channel: channelName, recipient: recipient.accountId, status: 'FAILED', error: safeError(failure) });
          continue;
        }

        const notification = this.notification(message, plan, recipient, requested);
        const deliveryKey = `${message.deliveryKey()}:${recipient.accountId}:${channelName}`;
        const context = {
          message, plan, recipient, notification, required, deliveryKey,
          delivery: (result = {}) => this.deliveryRecord({ message, plan, recipient, channelName, deliveryKey, ...result }),
        };
        try {
          const result = await channel.deliver(context);
          const value = result.toJSON?.() || result;
          await this.repository.appendDelivery(this.deliveryRecord({
            message, plan, recipient, channelName, deliveryKey,
            status: value.status,
            messageId: value.messageId,
          }));
          deliveries.push({ recipient: recipient.accountId, ...value });
        } catch (error) {
          await this.repository.appendDelivery(this.deliveryRecord({
            message, plan, recipient, channelName, deliveryKey,
            status: 'FAILED', error: safeError(error),
          })).catch(() => undefined);
          if (required || this.config.channels?.[channelName]?.required === true) requiredFailures.push(error);
          deliveries.push({ channel: channelName, recipient: recipient.accountId, status: 'FAILED', error: safeError(error) });
        }
      }
    }

    if (requiredFailures.length) {
      throw new NotificationDeliveryError('One or more required notification channels failed.', {
        cause: requiredFailures[0],
        details: { failures: requiredFailures.map(safeError) },
        retryable: requiredFailures.some((error) => error?.retryable !== false),
      });
    }

    return deepFreeze({
      status: 'DELIVERED',
      recipients: recipients.length,
      deliveries,
    });
  }

  notification(message, plan, recipient, channels) {
    const createdAt = nowIso(this.clock);
    const dedupeKey = `${message.deliveryKey()}:${plan.category}`;
    return new NotificationRecord({
      id: deterministicId('fpl-notification', `${dedupeKey}:${recipient.accountId}`),
      dedupeKey,
      recipientAccountId: recipient.accountId,
      recipientPersonId: recipient.personId,
      organizationId: recipient.organizationId || message.organizationId,
      category: plan.category,
      event: message.event,
      title: plan.title,
      body: plan.body,
      actionUrl: plan.actionUrl,
      urgency: plan.urgency,
      status: 'UNREAD',
      channels,
      source: {
        source: message.source,
        outboxId: message.sourceRecordId,
        aggregateType: message.aggregateType,
        aggregateId: message.aggregateId,
        instanceId: message.instanceId,
        correlationId: message.correlationId,
      },
      metadata: plan.metadata,
      createdAt,
      updatedAt: createdAt,
      expiresAt: plan.expiresAt,
    });
  }

  deliveryRecord(input) {
    const createdAt = nowIso(this.clock);
    return {
      id: deterministicId('fpl-notification-delivery', input.deliveryKey),
      dedupeKey: input.deliveryKey,
      source: input.message.source,
      outboxId: input.message.sourceRecordId,
      event: input.message.event,
      recipientAccountId: input.recipient.accountId,
      organizationId: input.recipient.organizationId || input.message.organizationId,
      channel: input.channelName,
      category: input.plan.category,
      status: String(input.status || 'DELIVERED').toUpperCase(),
      messageId: input.messageId || null,
      error: input.error || null,
      createdAt,
      deliveredAt: String(input.status || 'DELIVERED').toUpperCase() === 'DELIVERED' ? createdAt : null,
    };
  }

  async preferencesFor(recipient) {
    const stored = await this.repository.getPreferences(recipient.accountId, recipient.organizationId);
    return stored || {
      accountId: recipient.accountId,
      organizationId: recipient.organizationId,
      channels: { inApp: true, mail: this.config.channels?.mail?.defaultEnabled === true },
    };
  }

  channelEnabled(name, preferences, required) {
    if (required) return true;
    if (name === 'in-app') return preferences?.channels?.inApp !== false;
    if (name === 'mail') return preferences?.channels?.mail === true && this.config.channels?.mail?.enabled === true;
    if (name === 'events') return this.config.channels?.events?.enabled !== false;
    return true;
  }
}

export default NotificationDeliveryService;
