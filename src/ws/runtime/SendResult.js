'use strict';

export const SEND_STATUS = Object.freeze({
  WRITTEN: 'written',
  QUEUED: 'queued',
  BACKPRESSURED: 'backpressured',
  PENDING: 'pending',
  DROPPED: 'dropped',
  REJECTED: 'rejected',
  CLOSED: 'closed',
  FAILED: 'failed'
});

const ACCEPTED = new Set([
  SEND_STATUS.WRITTEN,
  SEND_STATUS.QUEUED,
  SEND_STATUS.BACKPRESSURED,
  SEND_STATUS.PENDING
]);

export function createSendResult(status, details = {}) {
  const normalized = Object.values(SEND_STATUS).includes(status)
    ? status
    : SEND_STATUS.FAILED;

  const accepted = details.accepted ?? ACCEPTED.has(normalized);

  return {
    status: normalized,
    accepted: accepted === true,
    written: details.written ?? normalized === SEND_STATUS.WRITTEN,
    queued: details.queued ?? normalized === SEND_STATUS.QUEUED,
    pending: details.pending ?? normalized === SEND_STATUS.PENDING,
    backpressured: details.backpressured ?? normalized === SEND_STATUS.BACKPRESSURED,
    dropped: details.dropped ?? normalized === SEND_STATUS.DROPPED,
    rejected: details.rejected ?? (
      normalized === SEND_STATUS.REJECTED ||
      normalized === SEND_STATUS.CLOSED ||
      normalized === SEND_STATUS.FAILED
    ),
    retryable: details.retryable === true,
    reason: details.reason || null,
    code: details.code || null,
    bytes: Math.max(0, Number(details.bytes) || 0),
    queueBytes: Math.max(0, Number(details.queueBytes) || 0),
    queueMessages: Math.max(0, Number(details.queueMessages) || 0),
    transportBufferedBytes: Math.max(0, Number(details.transportBufferedBytes) || 0),
    at: details.at || Date.now(),
    error: details.error || null,
    meta: details.meta || null
  };
}

export function normalizeSendResult(value, details = {}) {
  if (value && typeof value === 'object' && typeof value.accepted === 'boolean') {
    return createSendResult(value.status || (value.accepted ? SEND_STATUS.QUEUED : SEND_STATUS.REJECTED), {
      ...details,
      ...value
    });
  }

  if (value === true) {
    return createSendResult(SEND_STATUS.WRITTEN, details);
  }

  if (value === false) {
    return createSendResult(
      details.accepted === true ? SEND_STATUS.BACKPRESSURED : SEND_STATUS.REJECTED,
      details
    );
  }

  if (value && typeof value.then === 'function') {
    return createSendResult(SEND_STATUS.PENDING, {
      ...details,
      accepted: true,
      pending: true,
      meta: { ...(details.meta || {}), promise: value }
    });
  }

  return createSendResult(SEND_STATUS.REJECTED, details);
}

export function isAcceptedSendResult(result) {
  return !!result && result.accepted === true;
}

export function legacySendBoolean(result) {
  if (!result || result.accepted !== true) return false;
  return result.written === true && result.backpressured !== true && result.queued !== true;
}

export default Object.freeze({
  SEND_STATUS,
  createSendResult,
  normalizeSendResult,
  isAcceptedSendResult,
  legacySendBoolean
});
