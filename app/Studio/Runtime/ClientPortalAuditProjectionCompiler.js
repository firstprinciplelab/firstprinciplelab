'use strict';

import { deepFreeze, sha256 } from '../Support/canonical.js';

const CLIENT_ACTIONS = new Set([
  'studio.client.message.created',
  'studio.client.review.recorded',
  'studio.client.approval.recorded',
  'studio.client.support.created',
  'studio.client.approval.workflow-committed',
]);

export class ClientPortalAuditProjectionCompiler {
  compile({ engagement, audit = [], records = [], limit = 250 }) {
    const recordEvents = records
      .filter((record) => (
        record.clientOrganizationId === engagement.clientOrganizationId
        && record.visibility === 'CLIENT'
      ))
      .map((record) => ({
        id: `record:${record.id}`,
        kind: 'record',
        action: record.type,
        title: record.title,
        status: record.status,
        actorId: record.createdBy,
        at: record.createdAt,
        version: record.version,
      }));

    const auditEvents = audit
      .filter((record) => (
        record.engagementId === engagement.id
        && record.clientOrganizationId === engagement.clientOrganizationId
        && record.visibility === 'CLIENT'
        && CLIENT_ACTIONS.has(record.action)
      ))
      .map((record) => ({
        id: `audit:${record.id}`,
        kind: 'audit',
        action: record.action,
        title: record.summary || 'Client action recorded',
        status: record.status || 'COMMITTED',
        actorId: record.actorId,
        at: record.at,
        version: record.engagementVersion || null,
      }));

    const items = [...recordEvents, ...auditEvents]
      .sort((left, right) => String(left.at || '').localeCompare(String(right.at || '')))
      .slice(-Math.max(1, Number(limit || 250)));

    const projection = {
      schema: 'fpl.client-engagement-audit-projection.v1',
      engagementId: engagement.id,
      clientOrganizationId: engagement.clientOrganizationId,
      items,
    };

    return deepFreeze({ ...projection, fingerprint: sha256(projection) });
  }
}

export default ClientPortalAuditProjectionCompiler;
