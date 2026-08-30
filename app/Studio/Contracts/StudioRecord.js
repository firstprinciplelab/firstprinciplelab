'use strict';

import { deepFreeze, safeText } from '../Support/canonical.js';
import { StudioValidationError } from '../Errors/StudioErrors.js';

export const STUDIO_RECORD_TYPES = Object.freeze([
  'INQUIRY',
  'DISCOVERY',
  'REQUIREMENT',
  'ARCHITECTURE_DECISION',
  'RISK',
  'PROPOSAL',
  'AGREEMENT',
  'ENGINEERING_NOTE',
  'QUALITY_EVIDENCE',
  'MILESTONE',
  'DELIVERABLE',
  'FILE',
  'CLIENT_MESSAGE',
  'CLIENT_REVIEW',
  'CLIENT_APPROVAL',
  'DEPLOYMENT',
  'SUPPORT_CASE',
  'RETROSPECTIVE',
  'SANITIZATION_DECISION',
  'AUDIT',
]);

export function createStudioRecord(input = {}) {
  const type = safeText(input.type, 100);
  if (!STUDIO_RECORD_TYPES.includes(type)) {
    throw new StudioValidationError(`Unknown Studio record type: ${type}`);
  }
  if (!input.id || !input.engagementId || !input.organizationId) {
    throw new StudioValidationError('A Studio record requires id, engagementId, and organizationId.');
  }

  return deepFreeze({
    id: safeText(input.id, 180),
    engagementId: safeText(input.engagementId, 180),
    organizationId: safeText(input.organizationId, 180),
    clientOrganizationId: input.clientOrganizationId
      ? safeText(input.clientOrganizationId, 180)
      : null,
    type,
    title: safeText(input.title, 500),
    body: safeText(input.body, 20000),
    status: safeText(input.status || 'ACTIVE', 80),
    visibility: safeText(input.visibility || 'INTERNAL', 80),
    version: Math.max(1, Number(input.version || 1)),
    createdBy: safeText(input.createdBy, 180),
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: input.updatedAt || input.createdAt || new Date().toISOString(),
    data: deepFreeze({ ...(input.data || {}) }),
  });
}
