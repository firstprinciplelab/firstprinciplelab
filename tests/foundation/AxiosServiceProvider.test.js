'use strict';

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import test from 'node:test';

import ServiceContainer from '../../../src/foundation/ServiceContainer.js';
import { ReadinessRegistry } from '../../../src/foundation/diagnostics/ReadinessRegistry.js';
import {
  AxiosServiceProvider,
  AXIOS_PROVIDER_STATES,
} from '../../../src/foundation/providers/AxiosServiceProvider.js';
import { FakeTransport } from '#axios/src/enterprise/index.js';

function createLogger() {
  return { debug() {}, info() {}, warn() {}, error() {}, log() {} };
}

function baseConfiguration(overrides = {}) {
  return {
    profile: 'compat',
    cache: { enabled: false },
    workers: { json: { enabled: false } },
    security: { allowPrivateNetworks: true, allowLoopback: true },
    provider: {
      enabled: true,
      required: false,
      boot: {
        eagerDefault: false,
        healthCheckOnBoot: false,
        freezeClients: false,
        bootSummary: false,
      },
      health: { enabled: true },
      integrations: {
        applicationHelpers: { enabled: true, collision: 'keep' },
        readiness: { enabled: true },
      },
      testing: { enabled: false },
      bindings: { collision: 'replace' },
    },
    ...overrides,
  };
}

function createApplication(axiosConfiguration) {
  const logger = createLogger();
  const container = new ServiceContainer(null, logger, { profile: 'v1' });
  const events = new EventEmitter();
  events.dispatch = events.emit.bind(events);
  const config = {
    get(key, fallback = undefined) {
      return key === 'axios' ? axiosConfiguration : fallback;
    },
  };

  const application = {
    environment: 'development',
    container,
    resolve(key) { return container.resolve(key); },
    tryResolve(key, fallback = null) {
      try { return container.resolve(key); }
      catch { return fallback; }
    },
    singleton(key, factory) { return container.singleton(key, factory); },
    instance(key, value) { return container.instance(key, value); },
    alias(alias, target) { return container.alias(alias, target); },
    tag(key, ...tags) { return container.tag(key, ...tags); },
    tagged(tag) { return container.tagged(tag); },
    has(key) { return container.has(key); },
    bound(key) { return container.has(key); },
    http() { return 'inbound-http-server'; },
  };

  container.instance('app', application);
  container.instance('config', config);
  container.instance('events', events);
  container.instance('logger', logger);
  container.instance('app.readiness', new ReadinessRegistry());

  return { application, container, events };
}

async function createJsonServer(body = { ok: true }) {
  const server = http.createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(body));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('provider binds the enterprise surface and preserves inbound app.http()', async () => {
  const endpoint = await createJsonServer({ provider: true });
  const { application, container } = createApplication(baseConfiguration({
    provider: {
      ...baseConfiguration().provider,
      boot: {
        ...baseConfiguration().provider.boot,
        eagerDefault: true,
        healthCheckOnBoot: true,
        failFast: true,
      },
      testing: { enabled: true },
    },
  }));
  const inboundHttp = application.http;
  const provider = new AxiosServiceProvider(application).register();

  try {
    await provider.boot();
    assert.equal(provider.state, AXIOS_PROVIDER_STATES.READY);
    assert.equal(application.http, inboundHttp);
    assert.equal(application.http(), 'inbound-http-server');
    assert.equal(typeof application.axios, 'function');
    assert.equal(typeof application.httpClient, 'function');

    const response = await application.axios().get(endpoint.url);
    assert.equal(response.data.provider, true);
    assert.equal((await provider.readiness({ instantiate: true })).ok, true);
    assert.equal(container.tagged('console.command').length, 7);
    assert.match(provider.prometheus(), /rawnode_axios_provider_state/);
  } finally {
    await provider.teardown();
    await endpoint.close();
  }

  assert.equal(provider.state, AXIOS_PROVIDER_STATES.CLOSED);
  assert.equal(Object.prototype.hasOwnProperty.call(application, 'axios'), false);
  assert.equal(application.http, inboundHttp);
});

test('boot and teardown are idempotent single-flight operations', async () => {
  const { application } = createApplication(baseConfiguration());
  const provider = new AxiosServiceProvider(application).register();
  const bootOne = provider.boot();
  const bootTwo = provider.boot();
  assert.equal(bootOne, bootTwo);
  await bootOne;

  const closeOne = provider.teardown();
  const closeTwo = provider.teardown();
  assert.equal(closeOne, closeTwo);
  await closeOne;
  assert.equal(provider.state, AXIOS_PROVIDER_STATES.CLOSED);
});

test('optional disabled provider remains ready without constructing a manager', async () => {
  const configuration = baseConfiguration({
    provider: {
      ...baseConfiguration().provider,
      enabled: false,
      required: false,
    },
  });
  const { application } = createApplication(configuration);
  const provider = new AxiosServiceProvider(application).register();
  await provider.boot();

  assert.equal(provider.state, AXIOS_PROVIDER_STATES.DISABLED);
  assert.equal((await provider.readiness()).ok, true);
  assert.deepEqual(provider.snapshot().manager, { state: 'lazy' });
  await provider.teardown();
});

test('production boot freezes clients and omits the testing surface unless enabled', async () => {
  const configuration = baseConfiguration({
    profile: 'production',
    workers: { json: { enabled: false } },
    security: {
      allowPrivateNetworks: false,
      allowLoopback: false,
      allowedHosts: ['example.com'],
    },
    provider: {
      ...baseConfiguration().provider,
      boot: {
        ...baseConfiguration().provider.boot,
        eagerDefault: true,
        healthCheckOnBoot: true,
        freezeClients: true,
        failFast: true,
      },
      testing: { enabled: false },
    },
  });
  const { application, container } = createApplication(configuration);
  const provider = new AxiosServiceProvider(application).register();

  try {
    await provider.boot();
    assert.equal(provider.client().frozen, true);
    assert.equal(container.has('axios.testing'), false);
  } finally {
    await provider.teardown();
  }
});

test('tagged macros and request interceptors are installed before client freezing', async () => {
  let receivedHeader = null;
  const server = http.createServer((request, response) => {
    receivedHeader = request.headers['x-rawnode-provider'];
    response.setHeader('content-type', 'application/json');
    response.end('{"extensions":true}');
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const { application, container } = createApplication(baseConfiguration());
  container.instance('test.axios.macro', {
    name: 'providerIdentity',
    handler() { return `client:${this.name}`; },
  });
  container.tag('test.axios.macro', 'axios.macro');
  container.instance('test.axios.interceptor', {
    phase: 'request',
    priority: 100,
    handler(request) {
      request.headers.set('X-RawNode-Provider', 'enterprise');
      return request;
    },
  });
  container.tag('test.axios.interceptor', 'axios.interceptor');

  const provider = new AxiosServiceProvider(application).register();
  try {
    await provider.boot();
    const client = provider.client();
    assert.equal(client.providerIdentity(), 'client:default');
    const response = await client.get(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(response.data.extensions, true);
    assert.equal(receivedHeader, 'enterprise');
  } finally {
    await provider.teardown();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('RawNode Cache adapter is optional, namespaced, and externally owned', async () => {
  const records = new Map();
  let closed = false;
  const cache = {
    async get(key) { return records.get(key) ?? null; },
    async set(key, value) { records.set(key, value); return true; },
    async delete(key) { return records.delete(key); },
    async clear() { records.clear(); return true; },
    async close() { closed = true; },
  };
  const configuration = baseConfiguration({
    provider: {
      ...baseConfiguration().provider,
      integrations: {
        ...baseConfiguration().provider.integrations,
        cache: {
          enabled: true,
          required: true,
          binding: 'cache',
          prefix: 'test:http:',
        },
      },
    },
  });
  const { application, container } = createApplication(configuration);
  container.instance('cache', cache);
  const provider = new AxiosServiceProvider(application).register();

  try {
    await provider.boot();
    const adapter = application.resolve('axios.cache.rawnode');
    await adapter.set('users', { body: Buffer.from('cached'), status: 200 }, 1_000);
    const cached = await adapter.get('users');
    assert.equal(Buffer.from(cached.body).toString(), 'cached');
    assert.equal([...records.keys()][0].startsWith('test:http:'), true);
  } finally {
    await provider.teardown();
  }

  assert.equal(closed, false, 'provider must not close the injected shared cache service');
});

test('request-scope metadata propagates safely without replacing explicit outbound headers', async () => {
  const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
  const transport = new FakeTransport({ preventStray: true }).fake('*', {
    status: 200,
    headers: { 'content-type': 'application/json' },
    body: { context: true },
  });
  const configuration = baseConfiguration({
    provider: {
      ...baseConfiguration().provider,
      context: {
        enabled: true,
        propagateRequestId: true,
        propagateTrace: true,
        propagateTracestate: true,
        propagateBaggage: true,
        propagateTenant: true,
        trustedClients: ['default'],
        requestIdHeader: 'x-request-id',
        tenantHeader: 'x-tenant-id',
        maxHeaderBytes: 8 * 1024,
      },
    },
  });
  const { application, container } = createApplication(configuration);
  container.instance('axios.client.options', {
    transport,
    transportName: 'fake',
    ownsTransport: false,
  });
  const provider = new AxiosServiceProvider(application).register();

  try {
    await provider.boot();
    const inboundRequest = {
      id: 'request-from-inbound-scope',
      headers: {
        traceparent,
        tracestate: 'rawnode=framework',
        baggage: 'region=us-west-2',
      },
      context: { requestId: 'request-from-context' },
    };
    const response = await container.runInRequestScope(
      () => provider.client().get('https://upstream.example.test/context', {
        headers: { 'x-request-id': 'explicit-request-id' },
      }),
      new Map([
        ['request', inboundRequest],
        ['request.id', 'request-from-store'],
        ['tenantId', 'tenant-42'],
        ['http.context', { requestId: 'request-from-http-context' }],
      ]),
    );

    assert.equal(response.data.context, true);
    const record = transport.recorded()[0];
    assert.equal(record.request.headers.get('x-request-id'), 'explicit-request-id');
    assert.equal(record.request.headers.get('traceparent'), traceparent);
    assert.equal(record.request.headers.get('tracestate'), 'rawnode=framework');
    assert.equal(record.request.headers.get('baggage'), 'region=us-west-2');
    assert.equal(record.request.headers.get('x-tenant-id'), 'tenant-42');
    assert.equal(record.request.context.rawnode.requestId, 'request-from-store');
    assert.equal(record.request.context.rawnode.tenantId, 'tenant-42');
    assert.equal(record.request.tenant, 'tenant-42');
    assert.deepEqual(record.request.context.rawnode.propagatedHeaders.sort(), [
      'baggage',
      'traceparent',
      'tracestate',
      'x-tenant-id',
    ]);
    assert.equal(provider.metrics().provider.contextPropagations, 1);
    assert.equal(provider.metrics().provider.contextHeaders, 4);
  } finally {
    await provider.teardown();
  }

  assert.equal(transport.closed, false, 'provider must not close a borrowed fake transport');
});

test('invalid trace context and CRLF-bearing metadata are never forwarded', async () => {
  const transport = new FakeTransport({ preventStray: true }).fake('*', {
    status: 204,
    body: null,
  });
  const configuration = baseConfiguration({
    provider: {
      ...baseConfiguration().provider,
      context: {
        enabled: true,
        propagateRequestId: true,
        propagateTrace: true,
        propagateTracestate: true,
        propagateBaggage: true,
        propagateTenant: true,
        trustedClients: ['default'],
      },
    },
  });
  const { application, container } = createApplication(configuration);
  container.instance('axios.client.options', { transport, transportName: 'fake' });
  const provider = new AxiosServiceProvider(application).register();

  try {
    await provider.boot();
    await container.runInRequestScope(
      () => provider.client().head('https://upstream.example.test/unsafe-context'),
      new Map([
        ['request', {
          id: 'bad\r\nx-injected: true',
          headers: {
            traceparent: '00-not-a-valid-trace-parent',
            tracestate: 'vendor=value',
            baggage: 'safe=false\nother=true',
          },
        }],
        ['tenantId', 'tenant\r\nx-injected: true'],
      ]),
    );

    const headers = transport.recorded()[0].request.headers;
    assert.equal(headers.get('x-request-id'), undefined);
    assert.equal(headers.get('traceparent'), undefined);
    assert.equal(headers.get('tracestate'), undefined);
    assert.equal(headers.get('baggage'), undefined);
    assert.equal(headers.get('x-tenant-id'), undefined);
    assert.equal(headers.get('x-injected'), undefined);
    assert.equal(transport.recorded()[0].request.context.rawnode.requestId, null);
    assert.equal(transport.recorded()[0].request.context.rawnode.traceparent, null);
    assert.equal(transport.recorded()[0].request.context.rawnode.tenantId, null);
    assert.equal(transport.recorded()[0].request.tenant, null);
  } finally {
    await provider.teardown();
  }
});

test('sensitive baggage and tenant metadata are limited to explicitly trusted named clients', async () => {
  const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
  const transport = new FakeTransport({ preventStray: true }).fake('*', {
    status: 200,
    body: { trustedBoundary: true },
  });
  const configuration = baseConfiguration({
    clients: { external: {} },
    provider: {
      ...baseConfiguration().provider,
      context: {
        enabled: true,
        propagateRequestId: true,
        propagateTrace: true,
        propagateTracestate: true,
        propagateBaggage: true,
        propagateTenant: true,
        trustedClients: ['default'],
      },
    },
  });
  const { application, container } = createApplication(configuration);
  container.instance('axios.client.options', { transport, transportName: 'fake' });
  const provider = new AxiosServiceProvider(application).register();

  try {
    await provider.boot();
    await container.runInRequestScope(
      () => provider.client('external').get('https://external.example.test/data'),
      new Map([
        ['request', {
          id: 'request-external',
          headers: {
            traceparent,
            baggage: 'private-tenant-plan=enterprise',
          },
        }],
        ['tenantId', 'tenant-private'],
      ]),
    );

    const request = transport.recorded()[0].request;
    assert.equal(request.headers.get('x-request-id'), 'request-external');
    assert.equal(request.headers.get('traceparent'), traceparent);
    assert.equal(request.headers.get('baggage'), undefined);
    assert.equal(request.headers.get('x-tenant-id'), undefined);
    assert.equal(request.context.rawnode.tenantId, null);
    assert.equal(request.tenant, null);
  } finally {
    await provider.teardown();
  }
});

test('shutdown aborts and waits for an in-flight boot before closing owned clients', async () => {
  const transport = new FakeTransport({ preventStray: true }).fake('*', {
    status: 200,
    delayMs: 250,
    body: { ready: true },
  });
  const defaults = baseConfiguration();
  const configuration = baseConfiguration({
    provider: {
      ...defaults.provider,
      boot: {
        ...defaults.provider.boot,
        eagerDefault: true,
        healthCheckOnBoot: true,
        failFast: false,
        closeTimeoutMs: 2_000,
      },
      health: {
        enabled: true,
        probeOnBoot: true,
        probes: {
          default: {
            client: 'default',
            url: 'https://upstream.example.test/health',
            method: 'GET',
            statuses: [200],
            timeoutMs: 1_000,
            required: false,
          },
        },
      },
    },
  });
  const { application, container } = createApplication(configuration);
  container.instance('axios.client.options', {
    transport,
    transportName: 'fake',
    ownsTransport: false,
  });
  const provider = new AxiosServiceProvider(application).register();

  const boot = provider.boot();
  await new Promise((resolve) => setImmediate(resolve));
  const closeOne = provider.teardown();
  const closeTwo = provider.teardown();
  assert.equal(closeOne, closeTwo);
  await closeOne;
  await boot.catch(() => null);

  assert.equal(provider.state, AXIOS_PROVIDER_STATES.CLOSED);
  assert.equal(transport.closed, false);
  assert.equal(provider.metrics().provider.closeTotal, 1);
});
