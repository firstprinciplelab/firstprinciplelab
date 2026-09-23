'use strict';

import { deepFreeze, safeText, uniqueStrings } from '../Support/canonical.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export const FILE_ASSET_KINDS = Object.freeze([
  'FILE',
  'DELIVERABLE',
  'HANDOFF_PACKAGE',
  'ARCHITECTURE_ARTIFACT',
  'REQUIREMENTS_ARTIFACT',
  'QUALITY_EVIDENCE',
  'DEPLOYMENT_ARTIFACT',
  'SUPPORT_ARTIFACT',
]);

export const FILE_CLASSIFICATIONS = Object.freeze([
  'PUBLIC', 'INTERNAL', 'RESTRICTED', 'CONFIDENTIAL', 'CLIENT_CONFIDENTIAL',
  'SECURITY_SENSITIVE', 'PERSONAL_DATA', 'HIGHLY_RESTRICTED',
]);

export function createFileAsset(input = {}) {
  const required = ['id', 'scopeType', 'scopeId', 'organizationId', 'title', 'createdBy'];
  for (const key of required) {
    if (!String(input[key] || '').trim()) {
      throw new FileValidationError(`File asset requires ${key}.`);
    }
  }
  const kind = String(input.kind || 'FILE').toUpperCase();
  if (!FILE_ASSET_KINDS.includes(kind)) {
    throw new FileValidationError(`Unsupported file kind: ${kind}`);
  }
  const classification = String(input.classification || 'CLIENT_CONFIDENTIAL').toUpperCase();
  if (!FILE_CLASSIFICATIONS.includes(classification)) {
    throw new FileValidationError(`Unsupported file classification: ${classification}`);
  }
  const createdAt = input.createdAt || new Date().toISOString();
  return deepFreeze({
    id: safeText(input.id, 180),
    scopeType: safeText(input.scopeType, 120),
    scopeId: safeText(input.scopeId, 180),
    organizationId: safeText(input.organizationId, 180),
    clientOrganizationId: input.clientOrganizationId
      ? safeText(input.clientOrganizationId, 180)
      : null,
    kind,
    title: safeText(input.title, 500),
    description: safeText(input.description, 10_000),
    classification,
    labels: Object.freeze(uniqueStrings(input.labels)),
    currentVersionId: input.currentVersionId ? safeText(input.currentVersionId, 200) : null,
    status: safeText(input.status || 'ACTIVE', 80),
    version: Math.max(1, Number(input.version || 1)),
    retentionUntil: input.retentionUntil || null,
    createdBy: safeText(input.createdBy, 180),
    createdAt,
    updatedAt: input.updatedAt || createdAt,
    revokedAt: input.revokedAt || null,
    deletedAt: input.deletedAt || null,
    metadata: deepFreeze({ ...(input.metadata || {}) }),
  });
}
