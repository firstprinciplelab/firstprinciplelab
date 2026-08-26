'use strict';

export const DeliveryState = Object.freeze({
  NOT_ADMITTED: 'notAdmitted',
  QUEUED: 'queued',
  WRITTEN: 'written',
  POSSIBLY_EXECUTED: 'possiblyExecuted',
  SERVER_REJECTED: 'serverRejected',
  ACKNOWLEDGED: 'acknowledged',
  OUTCOME_UNKNOWN: 'outcomeUnknown',
});

export function writeWasAttempted(value) {
  const state = typeof value === 'string' ? value : value?.delivery;
  return state === DeliveryState.WRITTEN
    || state === DeliveryState.POSSIBLY_EXECUTED
    || state === DeliveryState.SERVER_REJECTED
    || state === DeliveryState.ACKNOWLEDGED
    || state === DeliveryState.OUTCOME_UNKNOWN;
}

export function withDelivery(error, delivery, details = null) {
  if (!error || typeof error !== 'object') return error;
  error.delivery = delivery;
  if (details && typeof details === 'object') {
    error.details = { ...(error.details || {}), ...details, delivery };
  }
  return error;
}
