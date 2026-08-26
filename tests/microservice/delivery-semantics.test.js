'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeliveryState,
  assertDeliveryAcknowledged,
  canRetryDelivery,
  deliveryPolicy,
} from '../../src/microservice/index.js';

const unknown = Object.assign(new Error('response lost'), {
  delivery: DeliveryState.OUTCOME_UNKNOWN,
  retryable: true,
});
const notAdmitted = Object.assign(new Error('rejected before write'), {
  delivery: DeliveryState.NOT_ADMITTED,
  retryable: true,
});

test('delivery modes expose distinct executable policies', () => {
  assert.deepEqual(
    Object.fromEntries(['best-effort', 'at-most-once', 'at-least-once', 'request-ack'].map((mode) => {
      const policy = deliveryPolicy(mode);
      return [mode, {
        inbox: policy.inbox,
        ack: policy.requiresAcknowledgement,
        retryAfterWrite: policy.retryAfterWrite,
        retainFailure: policy.retainFailure,
      }];
    })),
    {
      'best-effort': { inbox: false, ack: false, retryAfterWrite: false, retainFailure: false },
      'at-most-once': { inbox: true, ack: false, retryAfterWrite: false, retainFailure: true },
      'at-least-once': { inbox: true, ack: false, retryAfterWrite: true, retainFailure: false },
      'request-ack': { inbox: true, ack: true, retryAfterWrite: true, retainFailure: false },
    },
  );
});

test('delivery state controls retry safety rather than retryable=true alone', () => {
  for (const mode of ['best-effort', 'at-most-once', 'at-least-once', 'request-ack']) {
    assert.equal(canRetryDelivery(mode, notAdmitted, {}), true);
  }
  assert.equal(canRetryDelivery('best-effort', unknown, { idempotent: true }), false);
  assert.equal(canRetryDelivery('at-most-once', unknown, { idempotent: true }), false);
  assert.equal(canRetryDelivery('at-least-once', unknown, { idempotent: false }), false);
  assert.equal(canRetryDelivery('at-least-once', unknown, { idempotencyKey: 'key-1' }), false);
  assert.equal(canRetryDelivery('at-least-once', unknown, {
    idempotencyProtected: true,
    idempotencyKey: 'key-1',
  }), true);
  assert.equal(canRetryDelivery('request-ack', unknown, { idempotent: true }), true);
  assert.equal(canRetryDelivery('request-ack', unknown, { retryNonIdempotent: true }), true);
});

test('request-ack rejects queued or outcome-unknown transport results', () => {
  assert.throws(
    () => assertDeliveryAcknowledged('request-ack', { delivery: DeliveryState.QUEUED }),
    { code: 'MICROSERVICE_ACK_REQUIRED' },
  );
  assert.throws(
    () => assertDeliveryAcknowledged('request-ack', { delivery: DeliveryState.OUTCOME_UNKNOWN }),
    { code: 'MICROSERVICE_ACK_REQUIRED' },
  );
  const result = { delivery: DeliveryState.ACKNOWLEDGED, value: 7 };
  assert.equal(assertDeliveryAcknowledged('request-ack', result), result);
  assert.equal(assertDeliveryAcknowledged('at-least-once', { delivery: DeliveryState.QUEUED }).delivery, DeliveryState.QUEUED);
});
