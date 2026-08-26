'use strict';

import { commandResultError } from '../errors.js';

function number(value, fallback = 0) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

export function isAcknowledgedWrite(result) {
  return result?.acknowledged !== false;
}

export function attachRawWriteResult(value, result) {
  if (value && (typeof value === 'object' || typeof value === 'function')) {
    Object.defineProperty(value, 'raw', {
      value: result ?? null,
      enumerable: false,
      configurable: false,
      writable: false,
    });
  }
  return value;
}

export function assertWriteResult(result, context = {}) {
  const error = commandResultError(result, context);
  if (error) throw error;
  return result;
}

/**
 * Normalize server write responses without changing the public result facade.
 * Unacknowledged writes deliberately expose zero server-derived counters while
 * preserving locally-known identifiers through the caller-provided shape.
 */
export function normalizeWriteResult(result, shape = {}) {
  const acknowledged = shape.acknowledged ?? isAcknowledgedWrite(result);
  const value = {
    acknowledged,
    insertedCount: acknowledged ? number(result?.nInserted ?? result?.insertedCount, 0) : 0,
    matchedCount: acknowledged ? number(result?.nMatched ?? result?.matchedCount ?? result?.n, 0) : 0,
    modifiedCount: acknowledged ? number(result?.nModified ?? result?.modifiedCount, 0) : 0,
    deletedCount: acknowledged ? number(result?.nRemoved ?? result?.deletedCount ?? result?.n, 0) : 0,
    upsertedCount: acknowledged
      ? number(result?.nUpserted ?? result?.upsertedCount, Array.isArray(result?.upserted) ? result.upserted.length : 0)
      : 0,
    upsertedIds: Object.create(null),
  };
  if (acknowledged) {
    for (const item of result?.upserted || []) {
      if (item && item.index !== undefined) value.upsertedIds[item.index] = item._id;
    }
  }
  return attachRawWriteResult(Object.assign(value, shape), result);
}

export function normalizeInsertManyResult(result, insertedIds, submittedCount) {
  const acknowledged = isAcknowledgedWrite(result);
  return attachRawWriteResult({
    acknowledged,
    insertedCount: acknowledged ? number(result?.n, submittedCount) : 0,
    insertedIds: { ...(insertedIds || {}) },
  }, result);
}

export function normalizeInsertOneResult(result, insertedId) {
  return attachRawWriteResult({
    acknowledged: isAcknowledgedWrite(result),
    insertedId,
  }, result);
}

export function normalizeUpdateResult(result, options = {}) {
  const acknowledged = isAcknowledgedWrite(result);
  const upserted = acknowledged && Array.isArray(result?.upserted) ? result.upserted : [];
  const upsertedCount = upserted.length;
  const affected = acknowledged ? number(result?.n, 0) : 0;
  const compatibilityMatchedCount = options.compatibilityMatchedCount === true;
  return attachRawWriteResult({
    acknowledged,
    modifiedCount: acknowledged ? number(result?.nModified, 0) : 0,
    upsertedId: upserted[0]?._id ?? null,
    upsertedCount,
    matchedCount: compatibilityMatchedCount ? affected : Math.max(0, affected - upsertedCount),
  }, result);
}

export function normalizeDeleteResult(result) {
  const acknowledged = isAcknowledgedWrite(result);
  return attachRawWriteResult({
    acknowledged,
    deletedCount: acknowledged ? number(result?.n, 0) : 0,
  }, result);
}
