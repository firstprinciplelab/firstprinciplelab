'use strict';

export const NOTIFICATION_EVENTS = Object.freeze({
  CREATED: 'notification:created',
  DELIVERED: 'notification:delivered',
  DELIVERY_FAILED: 'notification:delivery-failed',
  OUTBOX_RETRY_SCHEDULED: 'notification:outbox-retry-scheduled',
  OUTBOX_DEAD_LETTERED: 'notification:outbox-dead-lettered',
  READ: 'notification:read',
  PREFERENCES_UPDATED: 'notification:preferences-updated',
});

export default NOTIFICATION_EVENTS;
