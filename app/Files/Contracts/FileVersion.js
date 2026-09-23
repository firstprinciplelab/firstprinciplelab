'use strict';

import { deepFreeze, safeText } from '../Support/canonical.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export const FILE_VERSION_STATES = Object.freeze([
  'UPLOAD_INTENT', 'CONTENT_RECEIVED', 'TYPE_VALIDATION', 'INTEGRITY_VERIFICATION',
  'SECURITY_SCAN', 'CLASSIFICATION', 'INTERNAL_REVIEW', 'CLIENT_SHARE_APPROVAL',
  'CLIENT_AVAILABLE', 'CLIENT_ACKNOWLEDGED', 'REVISION_REQUIRED', 'REVISED',
  'REJECTED', 'REVOKED', 'RETAINED', 'DELETED',
]);

export function createFileVersion(input = {}) {
  for (const key of ['id', 'assetId', 'workflowInstanceId', 'originalName', 'createdBy']) {
    if (!String(input[key] || '').trim()) throw new FileValidationError(`File version requires ${key}.`);
  }
  const state = String(input.state || 'UPLOAD_INTENT');
  if (!FILE_VERSION_STATES.includes(state)) throw new FileValidationError(`Unknown file state: ${state}`);
  const createdAt = input.createdAt || new Date().toISOString();
  return deepFreeze({
    id: safeText(input.id, 220),
    assetId: safeText(input.assetId, 180),
    sequence: Math.max(1, Number(input.sequence || 1)),
    workflowInstanceId: safeText(input.workflowInstanceId, 220),
    workflowVersion: Math.max(1, Number(input.workflowVersion || 1)),
    state,
    recordVersion: Math.max(1, Number(input.recordVersion || 1)),
    originalName: safeText(input.originalName, 500),
    safeName: safeText(input.safeName || input.originalName, 255),
    extension: safeText(input.extension || '', 32).toLowerCase(),
    declaredMimeType: safeText(input.declaredMimeType || 'application/octet-stream', 200),
    detectedMimeType: input.detectedMimeType ? safeText(input.detectedMimeType, 200) : null,
    expectedBytes: input.expectedBytes == null ? null : Number(input.expectedBytes),
    bytes: input.bytes == null ? null : Number(input.bytes),
    sha256: input.sha256 ? safeText(input.sha256, 64) : null,
    quarantineKey: input.quarantineKey ? safeText(input.quarantineKey, 500) : null,
    storageKey: input.storageKey ? safeText(input.storageKey, 500) : null,
    uploadTokenDigest: input.uploadTokenDigest ? safeText(input.uploadTokenDigest, 64) : null,
    uploadTokenExpiresAt: input.uploadTokenExpiresAt || null,
    uploadClaimId: input.uploadClaimId || null,
    uploadClaimedAt: input.uploadClaimedAt || null,
    uploadTokenUsedAt: input.uploadTokenUsedAt || null,
    scanStatus: safeText(input.scanStatus || 'PENDING', 80),
    scanResults: deepFreeze([...(input.scanResults || [])]),
    classification: safeText(input.classification || 'CLIENT_CONFIDENTIAL', 80),
    previewMode: safeText(input.previewMode || 'DOWNLOAD_ONLY', 80),
    supersedesVersionId: input.supersedesVersionId || null,
    successorVersionId: input.successorVersionId || null,
    createdBy: safeText(input.createdBy, 180),
    createdAt,
    receivedAt: input.receivedAt || null,
    verifiedAt: input.verifiedAt || null,
    promotedAt: input.promotedAt || null,
    updatedAt: input.updatedAt || createdAt,
    metadata: deepFreeze({ ...(input.metadata || {}) }),
  });
}
