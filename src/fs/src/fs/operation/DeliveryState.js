'use strict';

export const DeliveryState = Object.freeze({
  NOT_ADMITTED: 'notAdmitted',
  QUEUED: 'queued',
  ADMITTED: 'admitted',
  EXECUTING: 'executing',
  WRITTEN: 'written',
  POSSIBLY_EXECUTED: 'possiblyExecuted',
  SERVER_REJECTED: 'serverRejected',
  ACKNOWLEDGED: 'acknowledged',
  OUTCOME_UNKNOWN: 'outcomeUnknown',
  CANCELLED: 'cancelled',
});

const RANK = Object.freeze({
  [DeliveryState.NOT_ADMITTED]: 0,
  [DeliveryState.QUEUED]: 1,
  [DeliveryState.ADMITTED]: 2,
  [DeliveryState.EXECUTING]: 3,
  [DeliveryState.WRITTEN]: 4,
  [DeliveryState.POSSIBLY_EXECUTED]: 5,
  [DeliveryState.SERVER_REJECTED]: 6,
  [DeliveryState.ACKNOWLEDGED]: 7,
  [DeliveryState.OUTCOME_UNKNOWN]: 8,
  [DeliveryState.CANCELLED]: 9,
});

export function deliveryRank(state) {
  return RANK[state] ?? -1;
}

export function deliveryWasAttempted(value) {
  const state = typeof value === 'string' ? value : value?.delivery;
  return deliveryRank(state) >= deliveryRank(DeliveryState.WRITTEN)
    && state !== DeliveryState.CANCELLED;
}

export function deliveryMayHaveCommitted(value) {
  const state = typeof value === 'string' ? value : value?.delivery;
  return [
    DeliveryState.POSSIBLY_EXECUTED,
    DeliveryState.ACKNOWLEDGED,
    DeliveryState.OUTCOME_UNKNOWN,
  ].includes(state);
}

export function monotonicDelivery(current, next) {
  if (!next || !(next in RANK)) return current || DeliveryState.NOT_ADMITTED;
  if (!current || !(current in RANK)) return next;
  if (next === DeliveryState.OUTCOME_UNKNOWN || next === DeliveryState.CANCELLED) return next;
  return deliveryRank(next) >= deliveryRank(current) ? next : current;
}

export function withDelivery(error, delivery, details = null) {
  if (!error || typeof error !== 'object') return error;
  error.delivery = delivery;
  if (details && typeof details === 'object') {
    error.details = { ...(error.details || {}), ...details, delivery };
  }
  return error;
}
