'use strict';

import OperationsAuditRecord from '../Contracts/OperationsAuditRecord.js';
import { deepFreeze, nowIso } from '../Support/canonical.js';

export class OutboxRetentionService {
  constructor(options = {}) {
    this.sources = options.sources;
    this.repository = options.repository;
    this.clock = options.clock || Date;
    this.config = options.config || {};
  }

  async run(actor, options = {}) {
    const now = typeof this.clock?.now === 'function' ? this.clock.now() : Date.now();
    const apply = options.apply === true;
    const reason = String(options.reason || '').trim();
    const maxBatch = Math.max(1, Number(options.maxBatch || this.config.maxBatch) || 1_000);
    const deliveredBefore = new Date(now - days(this.config.deliveredDays, 30)).toISOString();
    const deadLetterBefore = new Date(now - days(this.config.deadLetterDays, 180)).toISOString();
    const auditBefore = new Date(now - days(this.config.operationsAuditDays, 365)).toISOString();
    const results = [];
    for (const source of this.sources.all()) {
      const delivered = await source.purge({ status: 'delivered', before: deliveredBefore, limit: maxBatch, dryRun: !apply });
      let deadLetter = { matched: 0, deleted: 0, dryRun: !apply };
      if (this.config.allowDeadLetterPurge === true) {
        deadLetter = await source.purge({ status: 'dead-letter', before: deadLetterBefore, limit: maxBatch, dryRun: !apply });
      }
      results.push({ source: source.id, delivered, deadLetter });
    }
    const operationsAudit = await this.repository.purgeOperationsAudit(auditBefore, { dryRun: !apply, limit: maxBatch });
    if (apply) {
      await this.repository.appendOperationsAudit(new OperationsAuditRecord({
        actorId: actor.id,
        organizationId: actor.organizationId,
        operation: 'outbox.retention',
        source: 'all',
        recordId: 'retention-run',
        reason,
        metadata: { deliveredBefore, deadLetterBefore, auditBefore, results, operationsAudit },
      }, { clock: this.clock }));
    }
    return deepFreeze({ apply, deliveredBefore, deadLetterBefore, auditBefore, results, operationsAudit, completedAt: nowIso(this.clock) });
  }
}

function days(value, fallback) { return Math.max(1, Number(value) || fallback) * 24 * 60 * 60 * 1_000; }

export default OutboxRetentionService;
