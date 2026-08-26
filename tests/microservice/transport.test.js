'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import {
  DeliveryState,
  EventTransportAdapter,
  HttpTransportAdapter,
  MicroserviceManager,
  ServiceInstance,
  createServiceEnvelope,
  defineService,
} from '../../src/microservice/index.js';

test('event transport selects exactly one synchronous dispatch surface', async () => {
  let deliveries = 0;
  const events = {
    dispatch() { deliveries++; return undefined; },
    emit() { deliveries++; return true; },
  };
  const adapter = new EventTransportAdapter(events);
  const instance = new ServiceInstance({
    service: 'notifications',
    instanceId: 'notifications-1',
    endpoints: { events: {} },
  });
  const envelope = createServiceEnvelope({
    service: 'notifications',
    operation: 'send',
    kind: 'event',
    payload: { message: 'hello' },
  });

  await adapter.call(instance, envelope);
  assert.equal(deliveries, 1);
});

test('service host advertises the events endpoint from operation contracts', async (t) => {
  const listeners = new Map();
  const events = {
    on(name, listener) {
      const list = listeners.get(name) || [];
      list.push(listener);
      listeners.set(name, list);
      return () => listeners.set(name, (listeners.get(name) || []).filter((entry) => entry !== listener));
    },
    dispatch(name, payload) {
      for (const listener of listeners.get(name) || []) void listener(payload);
    },
  };
  const fabric = new MicroserviceManager({
    events,
    configuration: {
      profile: 'enterprise',
      autoStart: false,
      definitionFiles: [],
      discovery: { driver: 'memory' },
      contracts: { freeze: false },
    },
  });
  t.after(() => fabric.close());

  fabric.registerService(defineService('notifications', {
    operations: { send: { kind: 'event', transports: ['events'] } },
  }), { send: async () => true });

  await fabric.start();
  assert.ok(fabric.host.instances.get('notifications').endpoint('events'));
});


test('HTTP transport rejects oversized responses without unhandled stream errors', async (t) => {
  const server = http.createServer((_req, res) => {
    const body = JSON.stringify({ ok: true, value: 'x'.repeat(4_096) });
    res.writeHead(200, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
    });
    res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const adapter = new HttpTransportAdapter({ maxResponseBytes: 128 });
  t.after(() => adapter.close());
  const instance = httpInstance(server.address().port);
  const envelope = createServiceEnvelope({
    service: 'reports',
    operation: 'large',
    kind: 'query',
    payload: null,
  });

  await assert.rejects(
    () => adapter.call(instance, envelope),
    (error) => {
      assert.equal(error.code, 'MICROSERVICE_RESPONSE_TOO_LARGE');
      assert.equal(error.delivery, DeliveryState.OUTCOME_UNKNOWN);
      assert.equal(error.retryable, false);
      return true;
    },
  );
  assert.equal(adapter.stats.calls, 1);
  assert.equal(adapter.stats.failures, 1);
  assert.equal(adapter.stats.successes, 0);
});

test('HTTP transport reports malformed JSON as an uncertain response outcome', async (t) => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const adapter = new HttpTransportAdapter();
  t.after(() => adapter.close());
  const envelope = createServiceEnvelope({
    service: 'reports',
    operation: 'malformed',
    kind: 'query',
    payload: null,
  });

  await assert.rejects(
    () => adapter.call(httpInstance(server.address().port), envelope),
    (error) => {
      assert.equal(error.code, 'MICROSERVICE_HTTP_RESPONSE_INVALID');
      assert.equal(error.delivery, DeliveryState.OUTCOME_UNKNOWN);
      assert.equal(error.retryable, true);
      return true;
    },
  );
  assert.equal(adapter.stats.failures, 1);
});

test('HTTP transport returns acknowledged operation results and accounts bytes once', async (t) => {
  const server = http.createServer((_req, res) => {
    const body = JSON.stringify({
      ok: true,
      delivery: DeliveryState.ACKNOWLEDGED,
      value: { accepted: true },
    });
    res.writeHead(200, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
    });
    res.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const adapter = new HttpTransportAdapter();
  t.after(() => adapter.close());
  const envelope = createServiceEnvelope({
    service: 'orders',
    operation: 'find',
    kind: 'query',
    payload: { id: 'order-1' },
  });
  const result = await adapter.call(httpInstance(server.address().port), envelope);

  assert.deepEqual(result.value, { accepted: true });
  assert.equal(result.delivery, DeliveryState.ACKNOWLEDGED);
  assert.equal(adapter.stats.calls, 1);
  assert.equal(adapter.stats.successes, 1);
  assert.equal(adapter.stats.failures, 0);
  assert.ok(adapter.stats.bytesIn > 0);
});

function httpInstance(port) {
  return new ServiceInstance({
    service: 'reports',
    instanceId: `reports-http-${port}`,
    endpoints: {
      http: {
        url: `http://127.0.0.1:${port}`,
        path: '/rpc',
      },
    },
  });
}
