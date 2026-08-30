'use strict';

import { deepFreeze, safeText, uniqueStrings } from '../Support/canonical.js';
import { StudioValidationError } from '../Errors/StudioErrors.js';

export const STUDIO_ENGAGEMENT_STATES = deepFreeze([
  'INQUIRY_RECEIVED',
  'QUALIFICATION',
  'DISCOVERY',
  'REQUIREMENTS',
  'ARCHITECTURE',
  'RISK_REVIEW',
  'PROPOSAL',
  'AGREEMENT',
  'ENGINEERING',
  'QUALITY_VALIDATION',
  'CLIENT_REVIEW',
  'PRODUCTION_APPROVAL',
  'DELIVERY',
  'SUPPORT',
  'RETROSPECTIVE',
  'SANITIZATION_REVIEW',
  'RESEARCH_INPUT',
  'CLOSED',
  'REJECTED',
  'DEFERRED',
  'REVISION_REQUIRED',
  'CANCELLED',
]);

export function createStudioEngagement(input = {}) {
  const id = safeText(input.id, 160);
  const organizationId = safeText(input.organizationId, 160);
  const clientOrganizationId = safeText(input.clientOrganizationId, 160);
  const title = safeText(input.title, 300);

  if (!id || !organizationId || !clientOrganizationId || !title) {
    throw new StudioValidationError(
      'An engagement requires id, institution organization, client organization, and title.',
    );
  }
  if (organizationId === clientOrganizationId) {
    throw new StudioValidationError('The client organization must be distinct from the institution.');
  }

  const state = safeText(input.state || 'INQUIRY_RECEIVED', 80);
  if (!STUDIO_ENGAGEMENT_STATES.includes(state)) {
    throw new StudioValidationError(`Unknown Studio engagement state: ${state}`);
  }

  return deepFreeze({
    id,
    organizationId,
    clientOrganizationId,
    clientMembershipIds: uniqueStrings(input.clientMembershipIds),
    workflowInstanceId: input.workflowInstanceId ? safeText(input.workflowInstanceId, 200) : null,
    title,
    summary: safeText(input.summary, 5000),
    state,
    version: Math.max(1, Number(input.version || 1)),
    visibility: input.visibility || 'PRIVATE',
    classification: input.classification || 'CONFIDENTIAL',
    createdBy: safeText(input.createdBy, 160),
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: input.updatedAt || input.createdAt || new Date().toISOString(),
    metadata: deepFreeze({ ...(input.metadata || {}) }),
  });
}
