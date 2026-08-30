'use strict';

import OutboxSource from './OutboxSource.js';
import OutboxMessage from '../Contracts/OutboxMessage.js';
import { NotificationLeaseLostError } from '../Errors/NotificationErrors.js';

export class IdentityOutboxSource extends OutboxSource {
  constructor(options = {}) {
    super(options.id || 'identity');
    this.repository = options.repository;
    this.leaseMs = Math.max(1_000, Number(options.leaseMs) || 30_000);
    if (!this.repository) throw new TypeError('IdentityOutboxSource requires an identity repository.');
  }

  async claim(options = {}) {
    const records = await this.repository.claimOutbox({
      owner: options.owner,
      limit: options.limit,
      now: options.now,
      leaseMs: options.leaseMs || this.leaseMs,
    });
    return (records || []).map((record) => new OutboxMessage({
      id: `${this.id}:${record.id}`,
      source: this.id,
      sourceRecordId: record.id,
      event: record.type || record.event,
      domain: 'identity',
      aggregateType: record.aggregateType || 'institutional-identity',
      aggregateId: record.aggregateId,
      organizationId: record.organizationId || record.payload?.organizationId || null,
      payload: record.payload || {},
      status: record.status,
      attempts: record.attempts,
      owner: record.owner,
      fence: record.fence,
      leaseExpiresAt: record.leaseExpiresAt,
      nextAttemptAt: record.nextAttemptAt,
      createdAt: record.createdAt,
      requestId: record.requestId,
      correlationId: record.correlationId,
    }));
  }

  renew(message, options = {}) {
    return leaseGuard(() => this.repository.renewOutboxLease(message.sourceRecordId, {
      owner: options.owner || message.owner,
      fence: message.fence,
      now: options.now,
      leaseMs: options.leaseMs || this.leaseMs,
    }));
  }

  delivered(message, result, options = {}) {
    return leaseGuard(() => this.repository.completeOutbox(message.sourceRecordId, {
      owner: options.owner || message.owner,
      fence: message.fence,
      deliveredAt: options.deliveredAt,
      result,
    }));
  }

  retry(message, error, options = {}) {
    return leaseGuard(() => this.repository.retryOutbox(message.sourceRecordId, {
      owner: options.owner || message.owner,
      fence: message.fence,
      attempts: options.attempts,
      nextAttemptAt: options.nextAttemptAt,
      error,
      updatedAt: options.updatedAt,
    }));
  }

  deadLetter(message, error, options = {}) {
    return leaseGuard(() => this.repository.deadLetterOutbox(message.sourceRecordId, {
      owner: options.owner || message.owner,
      fence: message.fence,
      attempts: options.attempts,
      error,
      deadLetteredAt: options.deadLetteredAt,
    }));
  }

  get(id) { return this.repository.getOutbox(id); }
  list(query = {}) { return this.repository.listOutbox({ ...query, status: nativeStatus(query.status) }); }
  replay(id, options = {}) { return this.repository.replayOutbox(id, options); }
  purge(options = {}) { return this.repository.purgeOutbox({ ...options, status: nativeStatus(options.status) }); }

  async diagnostics() {
    return { id: this.id, type: 'identity', ...(await this.repository.outboxDiagnostics()) };
  }
}

function nativeStatus(value) {
  if (!value) return value;
  return String(value).trim().toUpperCase().replace(/-/g, '_');
}

async function leaseGuard(operation) {
  try { return await operation(); }
  catch (error) {
    if (String(error?.code || '').includes('OUTBOX_LEASE_LOST')) {
      throw new NotificationLeaseLostError(undefined, { cause: error });
    }
    throw error;
  }
}

export default IdentityOutboxSource;
