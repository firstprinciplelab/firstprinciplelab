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
  return [DeliveryState.WRITTEN, DeliveryState.POSSIBLY_EXECUTED, DeliveryState.SERVER_REJECTED, DeliveryState.ACKNOWLEDGED, DeliveryState.OUTCOME_UNKNOWN].includes(state);
}
export function withDelivery(error, delivery, details = {}) { if (!error || typeof error !== 'object') return error; error.delivery = delivery; error.details = { ...(error.details || {}), ...details, delivery }; return error; }
export function operationResult(input = {}) { return Object.freeze({ ok: input.ok !== false, delivery: input.delivery || DeliveryState.ACKNOWLEDGED, value: input.value, error: input.error || null, endpoint: input.endpoint || null, transport: input.transport || null, attempts: Number(input.attempts || 1), durationMs: Number(input.durationMs || 0), metadata: Object.freeze({ ...(input.metadata || {}) }) }); }
export default DeliveryState;
