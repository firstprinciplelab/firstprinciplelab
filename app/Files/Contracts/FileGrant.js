'use strict';

import { deepFreeze, safeText, uniqueStrings } from '../Support/canonical.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export function createFileGrant(input = {}) {
  for (const key of ['id', 'assetId', 'versionId', 'subjectType', 'subjectId', 'createdBy']) {
    if (!String(input[key] || '').trim()) throw new FileValidationError(`File grant requires ${key}.`);
  }
  const createdAt = input.createdAt || new Date().toISOString();
  return deepFreeze({
    id: safeText(input.id, 220),
    assetId: safeText(input.assetId, 180),
    versionId: safeText(input.versionId, 220),
    organizationId: safeText(input.organizationId, 180),
    subjectType: safeText(input.subjectType, 80).toUpperCase(),
    subjectId: safeText(input.subjectId, 180),
    permissions: Object.freeze(uniqueStrings(input.permissions || ['read', 'download'])),
    createdBy: safeText(input.createdBy, 180),
    createdAt,
    expiresAt: input.expiresAt || null,
    revokedAt: input.revokedAt || null,
    revokedBy: input.revokedBy || null,
    reason: input.reason || null,
  });
}
