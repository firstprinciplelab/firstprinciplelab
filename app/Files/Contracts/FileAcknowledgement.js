'use strict';

import { deepFreeze, safeText } from '../Support/canonical.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export const FILE_ACKNOWLEDGEMENT_DECISIONS = Object.freeze([
  'RECEIVED', 'ACCEPTED', 'REVISION_REQUESTED',
]);

export function createFileAcknowledgement(input = {}) {
  for (const key of ['id', 'assetId', 'versionId', 'actorId', 'organizationId']) {
    if (!String(input[key] || '').trim()) throw new FileValidationError(`File acknowledgement requires ${key}.`);
  }
  const decision = String(input.decision || 'RECEIVED').toUpperCase();
  if (!FILE_ACKNOWLEDGEMENT_DECISIONS.includes(decision)) {
    throw new FileValidationError(`Unsupported acknowledgement decision: ${decision}`);
  }
  return deepFreeze({
    id: safeText(input.id, 220),
    assetId: safeText(input.assetId, 180),
    versionId: safeText(input.versionId, 220),
    actorId: safeText(input.actorId, 180),
    organizationId: safeText(input.organizationId, 180),
    decision,
    notes: safeText(input.notes, 5000),
    idempotencyKey: safeText(input.idempotencyKey, 220),
    createdAt: input.createdAt || new Date().toISOString(),
  });
}
