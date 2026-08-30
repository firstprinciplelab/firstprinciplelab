'use strict';

import OperationsAuditRecord from '../Contracts/OperationsAuditRecord.js';
import DeadLetterReplayPolicy from './DeadLetterReplayPolicy.js';
import OutboxRetentionService from './OutboxRetentionService.js';
import WorkerHealthService from './WorkerHealthService.js';
import { sanitizeOutboxRecord } from './OutboxSanitizer.js';
import { NotificationAuthorizationError, NotificationValidationError } from '../Errors/NotificationErrors.js';
import { deepFreeze, nowIso } from '../Support/canonical.js';

export class NotificationOperationsService {
  constructor(options = {}) {
    this.sources = options.sources;
    this.repository = options.repository;
    this.worker = options.worker;
    this.csrf = options.csrf;
    this.events = options.events || null;
    this.clock = options.clock || Date;
    this.config = options.config || {};
    this.replayPolicy = options.replayPolicy || new DeadLetterReplayPolicy(this.config.replay || {});
    this.healthService = options.healthService || new WorkerHealthService({
      repository: this.repository,
      sources: this.sources,
      worker: this.worker,
      clock: this.clock,
      config: this.config.health || {},
    });
    this.retention = options.retention || new OutboxRetentionService({
      sources: this.sources,
      repository: this.repository,
      clock: this.clock,
      config: this.config.retention || {},
    });
  }

  async overview(actor) {
    this.authorize(actor, 'notifications.operations.read');
    const [health, deadLetters, audit] = await Promise.all([
      this.healthService.snapshot(),
      this.listDeadLetters(actor, { limit: 20 }),
      this.repository.listOperationsAudit({ limit: 50 }),
    ]);
    return deepFreeze({
      health,
      deadLetters,
      audit,
      csrf: {
        retention: this.csrf.issue(actor, 'notifications.retention', '*'),
      },
    });
  }

  async listDeadLetters(actor, options = {}) {
    this.authorize(actor, 'notifications.dead-letter.read');
    const sourceFilter = options.source ? String(options.source) : null;
    const values = [];
    for (const source of this.sources.all()) {
      if (sourceFilter && source.id !== sourceFilter) continue;
      const records = await source.list({ status: 'dead-letter', limit: options.limit || 100 });
      for (const record of records) values.push(sanitizeOutboxRecord(record, source.id));
    }
    return deepFreeze(values.sort((left, right) => String(right.deadLetteredAt || right.updatedAt).localeCompare(String(left.deadLetteredAt || left.updatedAt))).slice(0, Math.max(1, Number(options.limit) || 100)));
  }

  async deadLetter(actor, sourceId, recordId) {
    this.authorize(actor, 'notifications.dead-letter.read');
    const source = this.requireSource(sourceId);
    const record = await source.get(recordId);
    if (!record) throw new NotificationValidationError('The dead-letter record was not found.');
    const sanitized = sanitizeOutboxRecord(record, source.id);
    return deepFreeze({
      record: sanitized,
      csrf: {
        replay: this.csrf.issue(actor, 'notifications.dead-letter.replay', `${source.id}:${recordId}:${sanitized.updatedAt || ''}`),
      },
    });
  }

  async replay(actor, input = {}) {
    this.authorize(actor, 'notifications.dead-letter.replay');
    const source = this.requireSource(input.source);
    const record = await source.get(input.recordId);
    const policy = this.replayPolicy.validate(record, input);
    this.csrf.verify(input.csrf, actor, 'notifications.dead-letter.replay', `${source.id}:${input.recordId}:${record?.updatedAt || ''}`);
    const replayedAt = nowIso(this.clock);
    const next = await source.replay(input.recordId, {
      actorId: actor.id,
      reason: policy.reason,
      replayedAt,
      expectedUpdatedAt: policy.expectedUpdatedAt,
    });
    const audit = new OperationsAuditRecord({
      actorId: actor.id,
      organizationId: actor.organizationId,
      operation: 'outbox.dead-letter.replay',
      source: source.id,
      recordId: input.recordId,
      reason: policy.reason,
      beforeStatus: record.status,
      afterStatus: next.status,
      requestId: input.requestId,
      correlationId: input.correlationId,
      metadata: { replayCount: next.replayCount || 1 },
    }, { clock: this.clock });
    await this.repository.appendOperationsAudit(audit);
    await emit(this.events, 'notifications:dead-letter-replayed', { audit: audit.toJSON() });
    return sanitizeOutboxRecord(next, source.id);
  }

  async runRetention(actor, input = {}) {
    this.authorize(actor, 'notifications.outbox.maintain');
    this.csrf.verify(input.csrf, actor, 'notifications.retention', '*');
    const reason = String(input.reason || '').trim();
    if (input.apply === true && reason.length < 30) throw new NotificationValidationError('Applied retention requires a reason of at least 30 characters.');
    return this.retention.run(actor, { apply: input.apply === true, reason });
  }

  async health(actor) {
    this.authorize(actor, 'notifications.worker.health');
    return this.healthService.snapshot();
  }

  requireSource(id) {
    const source = this.sources.get(String(id || ''));
    if (!source) throw new NotificationValidationError(`Unknown outbox source '${id}'.`);
    return source;
  }

  authorize(actor, permission) {
    actor?.assertAuthenticated?.();
    if (actor?.isOwner || actor?.hasRole?.('institution.owner') || actor?.can?.(permission)) return true;
    throw new NotificationAuthorizationError();
  }
}

async function emit(events, name, payload) {
  if (typeof events?.dispatch === 'function') return events.dispatch(name, payload);
  if (typeof events?.emit === 'function') return events.emit(name, payload);
  return false;
}

export default NotificationOperationsService;
