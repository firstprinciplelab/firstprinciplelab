'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeliveryState,
  EventTransportAdapter,
  MicroserviceManager,
  canRetryDelivery,
  createServiceEnvelope,
  defineService,
  deliveryPolicy,
  resolveMicroserviceCompatibilityProfile,
} from '../../src/microservice/index.js';

const key = '0123456789abcdef0123456789abcdef';

function manager(profile = 'enterprise') {
  return new MicroserviceManager({
    configuration: {
      profile,
      autoStart: false,
      definitionFiles: [],
      discovery: { driver: 'memory' },
      contracts: { freeze: false },
      security: { keyId: 'semantic-test-v1', key },
    },
  });
}

test('enterprise remote boundaries enforce contract metadata and signed envelopes while trusted local calls stay ergonomic', async (t) => {
  const fabric = manager('enterprise');
  t.after(() => fabric.close());
  const definition = defineService('semantic-boundary', {
    operations: { inspect: { kind: 'query', transports: ['local', 'http'] } },
  });
  fabric.registerService(definition, { inspect: async (payload) => payload });
  await fabric.start();

  const missingHash = createServiceEnvelope({
    service: definition.name,
    serviceVersion: definition.version,
    operation: 'inspect',
    operationVersion: '1.0.0',
    kind: 'query',
    contractHash: null,
    payload: { remote: true },
  });
  await assert.rejects(
    () => fabric.dispatcher.dispatch(missingHash, { transport: 'http' }),
    { code: 'MICROSERVICE_CONTRACT_HASH_REQUIRED' },
  );

  const unsigned = createServiceEnvelope({
    service: definition.name,
    serviceVersion: definition.version,
    operation: 'inspect',
    operationVersion: '1.0.0',
    kind: 'query',
    contractHash: definition.contractHash,
    payload: { remote: true },
  });
  await assert.rejects(
    () => fabric.dispatcher.dispatch(unsigned, { transport: 'http' }),
    { code: 'MICROSERVICE_SIGNATURE_REQUIRED' },
  );

  const local = createServiceEnvelope({
    service: definition.name,
    operation: 'inspect',
    kind: 'query',
    payload: { local: true },
  });
  assert.deepEqual(
    await fabric.dispatcher.dispatch(local, { transport: 'local', trustedEnvelope: true }),
    { local: true },
  );
});

test('delivery modes expose distinct retry, duplicate, and acknowledgement contracts', () => {
  assert.equal(deliveryPolicy('best-effort').inbox, false);
  assert.equal(deliveryPolicy('at-most-once').retryAfterWrite, false);
  assert.equal(deliveryPolicy('at-least-once').returnPreviousResult, true);
  assert.equal(deliveryPolicy('request-ack').requiresAcknowledgement, true);

  const beforeWrite = { delivery: DeliveryState.NOT_ADMITTED };
  const afterWrite = { delivery: DeliveryState.OUTCOME_UNKNOWN };
  assert.equal(canRetryDelivery('at-most-once', beforeWrite, { idempotent: false }), true);
  assert.equal(canRetryDelivery('at-most-once', afterWrite, { idempotent: false }), false);
  assert.equal(canRetryDelivery('at-least-once', afterWrite, { idempotent: true }), true);
  assert.equal(canRetryDelivery('request-ack', afterWrite, { idempotencyKey: 'key-1' }), false);
  assert.equal(canRetryDelivery('request-ack', afterWrite, { idempotencyProtected: true, idempotencyKey: 'key-1' }), true);
});

test('durable event transport fails during prepare when no outbox capability exists', async () => {
  const adapter = new EventTransportAdapter({ dispatch() {} }, { durable: true });
  await assert.rejects(
    () => adapter.prepare(),
    { code: 'MICROSERVICE_EVENT_OUTBOX_MISSING' },
  );
});

test('production profile is an executable fail-closed contract', () => {
  const profile = resolveMicroserviceCompatibilityProfile('production');
  assert.equal(profile.requireServiceVersion, true);
  assert.equal(profile.requireContractHash, true);
  assert.equal(profile.requireDeadlines, true);
  assert.equal(profile.requireAttemptIdentity, true);
  assert.equal(profile.allowUnsignedRemoteEnvelopes, false);
  assert.equal(profile.failClosedDiscovery, true);
  assert.equal(profile.requireDurableWorkflowStore, true);
});
