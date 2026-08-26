'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DeliveryState, MicroserviceManager, TransportAdapter, defineService, operationResult } from '../../src/microservice/index.js';

function manager(overrides = {}) {
  return new MicroserviceManager({ configuration: { profile: 'enterprise', autoStart: false, definitionFiles: [], discovery: { driver: 'memory' }, contracts: { freeze: false }, ...overrides } });
}

test('local service invocation uses discovery, selection, envelope and dispatcher', async (t) => {
  const fabric = manager(); t.after(() => fabric.close());
  fabric.registerService(defineService('echo', { operations: { reflect: { kind: 'query', transports: ['local'] } } }), { reflect: async (payload, context) => ({ payload, requestId: context.envelope.requestId }) });
  await fabric.start();
  const result = await fabric.call('echo', 'reflect', { value: 42 });
  assert.equal(result.payload.value, 42);
  assert.match(result.requestId, /^req_/);
  assert.equal(fabric.health().ready, true);
});

test('idempotent command executes once for concurrent duplicate keys', async (t) => {
  const fabric = manager(); t.after(() => fabric.close());
  let executions = 0;
  fabric.registerService(defineService('payments', { operations: { authorize: { kind: 'command', idempotent: true, idempotency: { required: true }, transports: ['local'] } } }), { authorize: async (payload) => { executions++; await new Promise((resolve) => setTimeout(resolve, 15)); return { approved: true, amount: payload.amount }; } });
  await fabric.start();
  const options = { idempotencyKey: 'payment-123' };
  const [first, second] = await Promise.all([fabric.call('payments', 'authorize', { amount: 50 }, options), fabric.call('payments', 'authorize', { amount: 50 }, options)]);
  assert.deepEqual(first, second);
  assert.equal(executions, 1);
});

test('idempotency key conflicts when payload changes', async (t) => {
  const fabric = manager(); t.after(() => fabric.close());
  fabric.registerService(defineService('billing', { operations: { charge: { kind: 'command', idempotent: true, idempotency: { required: true }, transports: ['local'] } } }), { charge: async (payload) => payload });
  await fabric.start();
  await fabric.call('billing', 'charge', { amount: 10 }, { idempotencyKey: 'same' });
  await assert.rejects(() => fabric.call('billing', 'charge', { amount: 20 }, { idempotencyKey: 'same' }), { code: 'MICROSERVICE_IDEMPOTENCY_CONFLICT' });
});

test('at-most-once delivery uses the inbox to suppress duplicate envelopes', async (t) => {
  const fabric = manager(); t.after(() => fabric.close());
  let executions = 0;
  const definition = defineService('ledger', {
    operations: {
      append: {
        kind: 'command',
        idempotent: false,
        delivery: 'at-most-once',
        idempotency: { required: false },
        transports: ['local'],
      },
    },
  });
  fabric.registerService(definition, {
    append: async () => {
      executions++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { accepted: true };
    },
  });
  await fabric.start();
  const { createServiceEnvelope } = await import('../../src/microservice/index.js');
  const envelope = createServiceEnvelope({
    id: 'message-at-most-once',
    service: 'ledger',
    operation: 'append',
    kind: 'command',
    contractHash: definition.contractHash,
    payload: { amount: 10 },
  });
  const [first, second] = await Promise.all([
    fabric.dispatcher.dispatch(envelope, { transport: 'local', trustedEnvelope: true }),
    fabric.dispatcher.dispatch(envelope, { transport: 'local', trustedEnvelope: true }),
  ]);
  assert.equal(executions, 1);
  assert.deepEqual(first, { accepted: true });
  assert.equal(second.duplicate, true);
});

test('single-endpoint idempotent retry reuses logical context after outcome-unknown failure', async (t) => {
  const fabric = manager({
    registration: { endpoints: { fault: {} } },
    retry: { maxAttempts: 2, baseDelayMs: 0, maxDelayMs: 0, jitter: 0 },
    security: { keyId: 'test-v1', key: '0123456789abcdef0123456789abcdef' },
  });
  t.after(() => fabric.close());
  const envelopes = [];
  class RetryTransport extends TransportAdapter {
    constructor() { super('fault'); }
    async call(instance, envelope) {
      envelopes.push(envelope);
      if (envelopes.length === 1) {
        throw Object.assign(new Error('response lost after write'), {
          code: 'ECONNRESET', retryable: true, delivery: DeliveryState.OUTCOME_UNKNOWN,
        });
      }
      return operationResult({
        ok: true,
        delivery: DeliveryState.ACKNOWLEDGED,
        value: { ok: true, attempt: envelope.attempt },
        endpoint: instance.instanceId,
        transport: this.name,
      });
    }
  }
  fabric.transport(new RetryTransport(), { replace: true });
  fabric.registerService(defineService('retry-query', {
    operations: { find: { kind: 'query', transports: ['fault'], retry: { maxAttempts: 2 } } },
  }), { find: async () => null });
  await fabric.start();
  const result = await fabric.call('retry-query', 'find', { id: 1 });
  assert.deepEqual(result, { ok: true, attempt: 2 });
  assert.equal(envelopes.length, 2);
  assert.equal(envelopes[0].requestId, envelopes[1].requestId);
  assert.equal(envelopes[0].correlationId, envelopes[1].correlationId);
  const firstTrace = envelopes[0].traceparent.split('-');
  const secondTrace = envelopes[1].traceparent.split('-');
  assert.equal(firstTrace[1], secondTrace[1]);
  assert.notEqual(firstTrace[2], secondTrace[2]);
  assert.equal(envelopes[0].id, envelopes[1].id);
  assert.notEqual(envelopes[0].attemptId, envelopes[1].attemptId);
});

test('idempotent command contract is rejected client-side without its required key', async (t) => {
  const fabric = manager();
  t.after(() => fabric.close());
  let executions = 0;
  fabric.registerService(defineService('required-key', {
    operations: { mutate: { kind: 'command', idempotent: true, transports: ['local'] } },
  }), { mutate: async () => { executions++; return true; } });
  await fabric.start();
  await assert.rejects(
    () => fabric.call('required-key', 'mutate', { value: 1 }),
    { code: 'MICROSERVICE_IDEMPOTENCY_REQUIRED' },
  );
  assert.equal(executions, 0);
});

