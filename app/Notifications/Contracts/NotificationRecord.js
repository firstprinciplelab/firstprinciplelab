'use strict';

import { deepFreeze, uniqueStrings } from '../Support/canonical.js';

export class NotificationRecord {
  constructor(input = {}) {
    this.id = required(input.id, 'Notification id');
    this.dedupeKey = required(input.dedupeKey, 'Notification dedupe key');
    this.recipientAccountId = required(input.recipientAccountId, 'Notification recipient');
    this.recipientPersonId = input.recipientPersonId == null ? null : String(input.recipientPersonId);
    this.organizationId = required(input.organizationId, 'Notification organization');
    this.category = required(input.category, 'Notification category');
    this.event = required(input.event, 'Notification event');
    this.title = required(input.title, 'Notification title');
    this.body = String(input.body || 'A First Principle Lab item requires attention.');
    this.actionUrl = String(input.actionUrl || '/workspace/work-queue');
    this.urgency = String(input.urgency || 'normal');
    this.status = String(input.status || 'UNREAD').toUpperCase();
    this.channels = Object.freeze(uniqueStrings(input.channels));
    this.source = deepFreeze({ ...(input.source || {}) });
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.createdAt = input.createdAt;
    this.updatedAt = input.updatedAt || input.createdAt;
    this.readAt = input.readAt || null;
    this.expiresAt = input.expiresAt || null;
    deepFreeze(this);
  }
  toJSON() { return { ...this }; }
}

function required(value, name) {
  const result = String(value || '').trim();
  if (!result) throw new TypeError(`${name} is required.`);
  return result;
}

export default NotificationRecord;
