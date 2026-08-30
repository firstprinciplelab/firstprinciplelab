'use strict';

import { deepFreeze, notificationId, nowIso } from '../Support/canonical.js';

export class OperationsAuditRecord {
  constructor(input = {}, options = {}) {
    const actorId = String(input.actorId || '').trim();
    const operation = String(input.operation || '').trim();
    const source = String(input.source || '').trim();
    const recordId = String(input.recordId || '').trim();
    if (!actorId || !operation || !source || !recordId) {
      throw new TypeError('OperationsAuditRecord requires actorId, operation, source, and recordId.');
    }
    this.id = String(input.id || notificationId('fpl-notification-operation'));
    this.actorId = actorId;
    this.organizationId = input.organizationId == null ? null : String(input.organizationId);
    this.operation = operation;
    this.source = source;
    this.recordId = recordId;
    this.reason = String(input.reason || '').trim().slice(0, 4_096) || null;
    this.beforeStatus = input.beforeStatus == null ? null : String(input.beforeStatus);
    this.afterStatus = input.afterStatus == null ? null : String(input.afterStatus);
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    this.requestId = input.requestId == null ? null : String(input.requestId);
    this.correlationId = input.correlationId == null ? null : String(input.correlationId);
    this.createdAt = String(input.createdAt || nowIso(options.clock || Date));
    Object.freeze(this);
  }
  toJSON() { return { ...this, metadata: { ...this.metadata } }; }
}

export default OperationsAuditRecord;
