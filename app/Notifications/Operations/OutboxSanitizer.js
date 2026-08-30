'use strict';

import { deepFreeze, normalizeOutboxStatus } from '../Support/canonical.js';

const BLOCKED_KEYS = /(?:password|secret|token|cookie|authorization|csrf|credential|private|session|reviewercomment|accessdecision|governanceexceptionreason)/i;

export function sanitizeOutboxRecord(record = {}, source = null) {
  const payload = record.payload && typeof record.payload === 'object' ? record.payload : {};
  return deepFreeze({
    source: source || record.source || null,
    id: String(record.id || record.sourceRecordId || ''),
    event: String(record.event || record.type || 'unknown'),
    status: normalizeOutboxStatus(record.status),
    aggregateType: record.aggregateType == null ? null : String(record.aggregateType),
    aggregateId: record.aggregateId == null ? null : String(record.aggregateId),
    instanceId: record.instanceId == null ? null : String(record.instanceId),
    organizationId: record.organizationId == null ? null : String(record.organizationId),
    attempts: Math.max(0, Number(record.attempts) || 0),
    replayCount: Math.max(0, Number(record.replayCount) || 0),
    fence: Math.max(0, Number(record.fence) || 0),
    owner: record.owner == null ? null : String(record.owner),
    createdAt: record.createdAt || null,
    updatedAt: record.updatedAt || null,
    claimedAt: record.claimedAt || null,
    deliveredAt: record.deliveredAt || null,
    deadLetteredAt: record.deadLetteredAt || null,
    nextAttemptAt: record.nextAttemptAt || null,
    leaseExpiresAt: record.leaseExpiresAt || null,
    lastError: record.lastError ? {
      name: String(record.lastError.name || 'Error'),
      code: record.lastError.code == null ? null : String(record.lastError.code),
      message: String(record.lastError.message || '').slice(0, 1_024),
      retryable: record.lastError.retryable === true,
    } : null,
    payloadKeys: Object.keys(payload).filter((key) => !BLOCKED_KEYS.test(key)).sort(),
    requestId: record.requestId == null ? null : String(record.requestId),
    correlationId: record.correlationId == null ? null : String(record.correlationId),
  });
}

export function assertNoRestrictedFields(value, path = '$', issues = []) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertNoRestrictedFields(entry, `${path}[${index}]`, issues));
    return issues;
  }
  if (!value || typeof value !== 'object') return issues;
  for (const [key, child] of Object.entries(value)) {
    const next = `${path}.${key}`;
    if (BLOCKED_KEYS.test(key)) issues.push(next);
    else assertNoRestrictedFields(child, next, issues);
  }
  return issues;
}
