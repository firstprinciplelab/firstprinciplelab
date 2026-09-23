'use strict';

import { deepFreeze, safeText } from '../Support/canonical.js';
import { FileValidationError } from '../Errors/FileErrors.js';

export function createDownloadIntent(input = {}) {
  for (const key of ['id', 'assetId', 'versionId', 'actorId', 'organizationId', 'tokenDigest']) {
    if (!String(input[key] || '').trim()) throw new FileValidationError(`Download intent requires ${key}.`);
  }
  const createdAt = input.createdAt || new Date().toISOString();
  return deepFreeze({
    id: safeText(input.id, 220),
    assetId: safeText(input.assetId, 180),
    versionId: safeText(input.versionId, 220),
    actorId: safeText(input.actorId, 180),
    organizationId: safeText(input.organizationId, 180),
    sessionId: safeText(input.sessionId || '', 220),
    tokenDigest: safeText(input.tokenDigest, 64),
    disposition: safeText(input.disposition || 'attachment', 40),
    maxUses: Math.max(1, Number(input.maxUses || 1)),
    uses: Math.max(0, Number(input.uses || 0)),
    createdAt,
    expiresAt: input.expiresAt,
    lastUsedAt: input.lastUsedAt || null,
    revokedAt: input.revokedAt || null,
  });
}
