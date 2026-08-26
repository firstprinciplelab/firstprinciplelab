'use strict';

import { ContractViolationError, DeliveryUncertainError } from '../errors/MicroserviceError.js';
import { DeliveryState, writeWasAttempted } from './DeliveryState.js';

const POLICIES = Object.freeze({
  'best-effort': Object.freeze({
    mode: 'best-effort',
    inbox: false,
    awaitDuplicate: false,
    returnPreviousResult: false,
    requiresAcknowledgement: false,
    retainFailure: false,
    retryBeforeWrite: true,
    retryAfterWrite: false,
  }),
  'at-most-once': Object.freeze({
    mode: 'at-most-once',
    inbox: true,
    awaitDuplicate: true,
    returnPreviousResult: false,
    requiresAcknowledgement: false,
    retainFailure: true,
    retryBeforeWrite: true,
    retryAfterWrite: false,
  }),
  'at-least-once': Object.freeze({
    mode: 'at-least-once',
    inbox: true,
    awaitDuplicate: true,
    returnPreviousResult: true,
    requiresAcknowledgement: false,
    retainFailure: false,
    retryBeforeWrite: true,
    retryAfterWrite: true,
  }),
  'request-ack': Object.freeze({
    mode: 'request-ack',
    inbox: true,
    awaitDuplicate: true,
    returnPreviousResult: true,
    requiresAcknowledgement: true,
    retainFailure: false,
    retryBeforeWrite: true,
    retryAfterWrite: true,
  }),
});

export const DELIVERY_POLICIES = POLICIES;

export function deliveryPolicy(mode = 'request-ack') {
  const key = String(mode || 'request-ack');
  const policy = POLICIES[key];
  if (!policy) {
    throw new ContractViolationError(`Unsupported microservice delivery mode '${key}'.`, {
      code: 'MICROSERVICE_DELIVERY_MODE_INVALID',
      details: { mode: key, supported: Object.keys(POLICIES) },
    });
  }
  return policy;
}

export const resolveDeliveryPolicy = deliveryPolicy;

export function canRetryDelivery(mode, error, context = {}) {
  const policy = deliveryPolicy(mode);
  const delivery = error?.delivery || DeliveryState.NOT_ADMITTED;
  const repeatable = context.idempotent === true
    || (context.idempotencyProtected === true && Boolean(context.idempotencyKey));

  if (delivery === DeliveryState.NOT_ADMITTED) return policy.retryBeforeWrite;
  if (!writeWasAttempted(error) && delivery !== DeliveryState.OUTCOME_UNKNOWN) {
    return policy.retryBeforeWrite;
  }
  if (!policy.retryAfterWrite) return false;
  if (repeatable) return true;
  return context.retryNonIdempotent === true;
}

export function assertDeliveryAcknowledged(mode, result, context = {}) {
  const policy = deliveryPolicy(mode);
  if (!policy.requiresAcknowledgement) return result;
  if (result?.delivery === DeliveryState.ACKNOWLEDGED) return result;
  throw new DeliveryUncertainError('The operation requires an acknowledgement, but no acknowledgement was observed.', {
    code: 'MICROSERVICE_ACK_REQUIRED',
    service: context.service || null,
    operation: context.operation || null,
    endpoint: context.endpoint || null,
    delivery: result?.delivery || DeliveryState.OUTCOME_UNKNOWN,
  });
}

export function duplicateDeliveryResult(record, messageId, context = {}) {
  if (record?.state === 'completed') return record.result;
  if (record?.state === 'failed') {
    throw new DeliveryUncertainError(
      record.error?.message || 'A prior at-most-once delivery failed and cannot be re-executed.',
      {
        code: 'MICROSERVICE_DUPLICATE_PREVIOUSLY_FAILED',
        service: context.service || null,
        operation: context.operation || null,
        details: { messageId, previous: record.error || null },
      },
    );
  }
  throw Object.assign(new Error('A duplicate microservice message is still being processed.'), {
    code: 'MICROSERVICE_DUPLICATE_IN_PROGRESS',
    status: 409,
    retryable: true,
    details: { messageId, state: record?.state || null },
  });
}

export default deliveryPolicy;
