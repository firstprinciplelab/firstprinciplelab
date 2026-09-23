'use strict';

import { deepFreeze, sha256 } from '../Support/canonical.js';
import ClientIsolationGuard from '../Security/ClientIsolationGuard.js';
import ClientPortalAuditProjectionCompiler from './ClientPortalAuditProjectionCompiler.js';

const CLIENT_VISIBLE_TYPES = Object.freeze([
  'MILESTONE', 'DELIVERABLE', 'FILE', 'CLIENT_MESSAGE', 'CLIENT_REVIEW',
  'CLIENT_APPROVAL', 'DEPLOYMENT', 'SUPPORT_CASE',
]);

export class ClientPortalProjectionCompiler {
  constructor(options = {}) {
    this.guard = options.guard || new ClientIsolationGuard();
    this.auditCompiler = options.auditCompiler || new ClientPortalAuditProjectionCompiler();
  }

  compile({ engagement, records = [], audit = [], actor = null, historyLimit = 250 }) {
    if (actor) this.guard.assertActor(actor, engagement);

    const visibleRecords = records
      .filter((record) => (
        record.clientOrganizationId === engagement.clientOrganizationId
        && CLIENT_VISIBLE_TYPES.includes(record.type)
        && record.visibility !== 'INTERNAL'
      ))
      .map((record) => this.guard.sanitizeRecord(record));

    const history = this.auditCompiler.compile({
      engagement,
      audit,
      records: visibleRecords,
      limit: historyLimit,
    });

    const projection = {
      schema: 'fpl.client-engagement-projection.v1',
      engagement: {
        id: engagement.id,
        title: engagement.title,
        summary: engagement.summary,
        state: engagement.state,
        version: engagement.version,
        clientOrganizationId: engagement.clientOrganizationId,
        updatedAt: engagement.updatedAt,
      },
      milestones: visibleRecords.filter((record) => record.type === 'MILESTONE'),
      deliverables: visibleRecords.filter((record) => record.type === 'DELIVERABLE'),
      files: visibleRecords.filter((record) => record.type === 'FILE'),
      messages: visibleRecords.filter((record) => record.type === 'CLIENT_MESSAGE'),
      reviews: visibleRecords.filter((record) => record.type === 'CLIENT_REVIEW'),
      approvals: visibleRecords.filter((record) => record.type === 'CLIENT_APPROVAL'),
      deployments: visibleRecords.filter((record) => record.type === 'DEPLOYMENT'),
      supportCases: visibleRecords.filter((record) => record.type === 'SUPPORT_CASE'),
      history: history.items,
      historyFingerprint: history.fingerprint,
    };

    this.guard.assertProjection(projection);
    return deepFreeze({ ...projection, fingerprint: sha256(projection) });
  }
}

export default ClientPortalProjectionCompiler;
