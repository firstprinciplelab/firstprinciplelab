'use strict';

import { deepFreeze, safeText, uniqueStrings } from '../Support/canonical.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export function createHandoffPackage(input = {}) {
  for (const key of ['id', 'engagementId', 'organizationId', 'clientOrganizationId', 'createdBy']) {
    if (!String(input[key] || '').trim()) {
      throw new FileValidationError(`Handoff package requires ${key}.`);
    }
  }
  const createdAt = input.createdAt || new Date().toISOString();
  return deepFreeze({
    id: safeText(input.id, 200),
    engagementId: safeText(input.engagementId, 180),
    organizationId: safeText(input.organizationId, 180),
    clientOrganizationId: safeText(input.clientOrganizationId, 180),
    sourceVersionIds: Object.freeze(uniqueStrings(input.sourceVersionIds)),
    idempotencyKey: input.idempotencyKey ? safeText(input.idempotencyKey, 200) : null,
    generatedAssetId: input.generatedAssetId || null,
    generatedVersionId: input.generatedVersionId || null,
    manifestFingerprint: input.manifestFingerprint || null,
    state: safeText(input.state || 'REQUESTED', 80),
    version: Math.max(1, Number(input.version || 1)),
    createdBy: safeText(input.createdBy, 180),
    createdAt,
    updatedAt: input.updatedAt || createdAt,
    completedAt: input.completedAt || null,
    failure: input.failure || null,
  });
}
