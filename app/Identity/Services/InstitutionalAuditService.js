'use strict';

import { stableId, nowIso, sha256, canonicalJson } from '../Support/canonical.js';

export default class InstitutionalAuditService {
  constructor({ repository, security = null, clock = Date }) { this.repository = repository; this.security = security?.default ?? security; this.clock = clock; this.previousHash = 'GENESIS'; }

  async append(event, { session = null } = {}) {
    const base = {
      id: stableId('fpl-audit'),
      type: String(event.type || 'institutional.event'),
      actorId: event.actorId || null,
      organizationId: event.organizationId || null,
      subjectType: event.subjectType || null,
      subjectId: event.subjectId || null,
      requestId: event.requestId || null,
      correlationId: event.correlationId || null,
      result: event.result || 'SUCCESS',
      details: event.details || null,
      occurredAt: nowIso(this.clock),
      previousHash: this.previousHash,
    };
    const hash = sha256(`${base.previousHash}\n${canonicalJson(base)}`);
    const record = { ...base, hash };
    await this.repository.appendAudit(record, { session });
    this.previousHash = hash;
    for (const name of ['append', 'record', 'write', 'audit']) {
      if (typeof this.security?.[name] === 'function') { await this.security[name](record); break; }
    }
    return record;
  }
}
