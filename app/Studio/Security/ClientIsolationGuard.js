'use strict';

import { ClientIsolationError } from '../Errors/StudioErrors.js';
import { expandStudioPermissions } from '../Authorization/StudioAccess.js';

export const FORBIDDEN_CLIENT_KEYS = Object.freeze([
  'internalNotes', 'internalRisk', 'privateEvidence', 'reviewerComments',
  'governanceException', 'accessDecision', 'auditChain', 'permissions',
  'session', 'password', 'secret', 'token', 'credential', 'researchDeliberation',
]);

function scan(value, path = '$', findings = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => scan(item, `${path}[${index}]`, findings));
    return findings;
  }
  if (!value || typeof value !== 'object') return findings;
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_CLIENT_KEYS.some((forbidden) => key.toLowerCase().includes(forbidden.toLowerCase()))) {
      findings.push(`${path}.${key}`);
    }
    scan(child, `${path}.${key}`, findings);
  }
  return findings;
}

export class ClientIsolationGuard {
  assertActor(actor, engagement) {
    if (!actor?.authenticated || !actor?.id) throw new ClientIsolationError();
    if (actor.organizationId !== engagement.clientOrganizationId) throw new ClientIsolationError();

    const permissions = expandStudioPermissions(actor.roles || [], actor.permissions || []);
    if (!permissions.includes('client.portal.access')) throw new ClientIsolationError();
    return true;
  }

  assertProjection(projection) {
    const findings = scan(projection);
    if (findings.length) {
      throw new ClientIsolationError('The client projection contains restricted internal fields.', {
        details: { findings },
      });
    }
    return true;
  }

  sanitizeRecord(record) {
    const allowed = {
      id: record.id,
      engagementId: record.engagementId,
      type: record.type,
      title: record.title,
      body: record.body,
      status: record.status,
      version: record.version,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      data: record.data || {},
    };
    this.assertProjection(allowed);
    return Object.freeze(allowed);
  }
}

export default ClientIsolationGuard;
