'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  DeliveryState,
  EndpointSelector,
  EventTransportAdapter,
  MicroserviceConfiguration,
  MicroserviceManager,
  ServiceHost,
  ServiceInstance,
  defineService,
} from '../../src/microservice/index.js';

test('endpoint selector ejects failed instances and restores them after success', () => {
  const selector = new EndpointSelector({
    strategy: 'round-robin',
    healthEjectionMs: 1_000,
    allowEjectedFallback: false,
  });
  const first = new ServiceInstance({
    service: 'catalog', instanceId: 'catalog-a', state: 'ready',
    endpoints: { http: { url: 'http://a' } },
  });
  const second = new ServiceInstance({
    service: 'catalog', instanceId: 'catalog-b', state: 'ready',
    endpoints: { http: { url: 'http://b' } },
  });
  assert.equal(selector.select([first, second], { service: 'catalog', transports: ['http'], now: 100 }).instanceId, 'catalog-a');
  selector.markFailure(first, { now: 100, ejectionMs: 1_000 });
  assert.equal(selector.select([first, second], { service: 'catalog', transports: ['http'], now: 200 }).instanceId, 'catalog-b');
  selector.markSuccess(first, { now: 300 });
  assert.equal(selector.endpointState(first).ejectedUntil, 0);
});

test('host lease state becomes lost only after the configured renewal threshold', async () => {
  const configuration = new MicroserviceConfiguration({
    profile: 'enterprise',
    discovery: {
      driver: 'memory', leaseTtlMs: 30_000, renewEveryMs: 10_000,
      maxRenewalFailures: 2,
    },
  });
  const instance = new ServiceInstance({
    service: 'orders', instanceId: 'node:orders', state: 'ready',
    version: '1.0.0', contractHash: 'hash', endpoints: { local: { inProcess: true } },
  });
  const registry = {
    async renew() { return null; },
    async deregister() { return true; },
  };
  const dispatcher = {
    beginDrain() {}, async waitForIdle() { return true; },
    health() { return { ok: true, ready: true, active: 0 }; },
  };
  const host = new ServiceHost({
    contracts: { register: (value) => value }, dispatcher, registry, configuration,
  });
  host.state = 'ready';
  host.instances.set('orders', instance);

  const first = await host.renew();
  assert.equal(first.ok, false);
  assert.equal(host.health().lease.state, 'degraded');
  assert.equal(host.health().lease.healthy, true);
  assert.equal(host.state, 'ready');

  await host.renew();
  assert.equal(host.health().lease.state, 'lost');
  assert.equal(host.health().lease.healthy, false);
  assert.equal(host.state, 'degraded');
});

test('host reports drain timeout distinctly and never emits drained on timeout', async () => {
  const configuration = new MicroserviceConfiguration({ profile: 'enterprise' });
  const events = new EventEmitter();
  const observed = [];
  events.on('microservice:host:drained', () => observed.push('drained'));
  events.on('microservice:host:drain-timeout', () => observed.push('timeout'));
  const host = new ServiceHost({
    contracts: { register: (value) => value },
    dispatcher: {
      beginDrain() {},
      async waitForIdle() { return false; },
      health() { return { ok: true, ready: false, active: 3 }; },
    },
    registry: { async renew() { return null; }, async deregister() { return true; } },
    configuration,
    events,
  });
  const result = await host.beginDrain({ timeoutMs: 1 });
  assert.equal(result.drained, false);
  assert.equal(result.active, 3);
  assert.equal(host.state, 'drain-timeout');
  assert.deepEqual(observed, ['timeout']);
});

test('durable events fail during prepare without an outbox and publish once with an outbox', async () => {
  const events = { dispatch() {} };
  const missing = new EventTransportAdapter(events, { durable: true });
  await assert.rejects(() => missing.prepare(), { code: 'MICROSERVICE_EVENT_OUTBOX_MISSING' });

  const calls = [];
  const adapter = new EventTransportAdapter(events, {
    durable: true,
    outbox: { async enqueue(...args) { calls.push(args); return { queued: true }; } },
  });
  await adapter.prepare();
  const instance = new ServiceInstance({
    service: 'notifications', instanceId: 'notifications-1', state: 'ready',
    endpoints: { events: { event: 'notifications:send' } },
  });
  const result = await adapter.call(instance, {
    id: 'message-1', attemptId: 'message-1:1', requestId: 'request-1',
    correlationId: 'correlation-1', causationId: null, tenantId: 'tenant-1',
    principal: null, traceparent: '00-11111111111111111111111111111111-2222222222222222-01',
    tracestate: null, idempotencyKey: 'message-1', service: 'notifications',
    serviceVersion: '1.0.0', operation: 'send', operationVersion: '1.0.0',
    contractHash: 'hash', payload: { text: 'hello' },
  }, { operation: { delivery: 'at-least-once' } });
  assert.equal(result.delivery, DeliveryState.QUEUED);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'notifications:send');
  assert.equal(calls[0][2].headers.attemptId, 'message-1:1');
});

test('manager rejects durable Events configuration during prepare when no outbox exists', async (t) => {
  const fabric = new MicroserviceManager({
    events: { dispatch() {} },
    configuration: {
      profile: 'enterprise', autoStart: false, definitionFiles: [],
      registration: { enabled: false }, contracts: { freeze: false },
      discovery: { driver: 'memory' }, idempotency: { driver: 'memory' },
      inbox: { driver: 'memory' }, workflows: { driver: 'memory' },
      deadLetters: { driver: 'memory' }, http: { enabled: false },
      events: { enabled: true, durable: true },
    },
  });
  t.after(() => fabric.close());
  fabric.registerService(defineService('events-only', {
    operations: { published: { kind: 'event', transports: ['events'] } },
  }), { published: async () => true });
  await assert.rejects(() => fabric.prepare(), { code: 'MICROSERVICE_EVENT_OUTBOX_MISSING' });
});
