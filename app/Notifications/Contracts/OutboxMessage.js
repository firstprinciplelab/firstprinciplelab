'use strict';

import { deepFreeze, normalizeOutboxStatus } from '../Support/canonical.js';

export class OutboxMessage {
  constructor(input = {}) {
    this.id = required(input.id, 'Outbox message id');
    this.source = required(input.source, 'Outbox message source');
    this.sourceRecordId = required(input.sourceRecordId, 'Outbox source record id');
    this.event = required(input.event, 'Outbox event');
    this.domain = input.domain == null ? null : String(input.domain);
    this.aggregateType = input.aggregateType == null ? null : String(input.aggregateType);
    this.aggregateId = input.aggregateId == null ? null : String(input.aggregateId);
    this.instanceId = input.instanceId == null ? null : String(input.instanceId);
    this.organizationId = input.organizationId == null ? null : String(input.organizationId);
    this.payload = deepFreeze({ ...(input.payload || {}) });
    this.instance = input.instance ? deepFreeze({ ...input.instance }) : null;
    this.status = normalizeOutboxStatus(input.status);
    this.attempts = Math.max(0, Number(input.attempts) || 0);
    this.fence = Math.max(0, Number(input.fence) || 0);
    this.owner = input.owner == null ? null : String(input.owner);
    this.leaseExpiresAt = input.leaseExpiresAt || null;
    this.nextAttemptAt = input.nextAttemptAt || null;
    this.createdAt = input.createdAt || null;
    this.requestId = input.requestId || null;
    this.correlationId = input.correlationId || null;
    deepFreeze(this);
  }

  deliveryKey() { return `${this.source}:${this.sourceRecordId}`; }
  toJSON() { return { ...this }; }
}

function required(value, name) {
  const result = String(value || '').trim();
  if (!result) throw new TypeError(`${name} is required.`);
  return result;
}

export default OutboxMessage;
