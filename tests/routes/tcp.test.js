'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RouteMetrics from '../../src/routes/core/RouteMetrics.js';
import MiddlewareResolver from '../../src/routes/core/MiddlewareResolver.js';
import MiddlewarePipeline from '../../src/routes/core/MiddlewarePipeline.js';
import ControllerActionResolver from '../../src/routes/core/ControllerActionResolver.js';
import RouteCompiler from '../../src/routes/core/RouteCompiler.js';
import TcpRouterAdapter from '../../src/routes/tcp/TcpRouterAdapter.js';
import { FakeSocket, FakeTcpEventRuntime, FakeTcpRpcRuntime, FakeTcpRpcResponse, TestContainer } from './helpers.js';

function router() {
  const container = new TestContainer();
  const metrics = new RouteMetrics();
  const resolver = new MiddlewareResolver({ container });
  const pipeline = new MiddlewarePipeline({ resolver, metrics });
  const controllers = new ControllerActionResolver({ container, metrics });
  const compiler = new RouteCompiler({ container, metrics, controllerResolver: controllers, middlewareResolver: resolver, middlewarePipeline: pipeline });
  return new TcpRouterAdapter({ container, metrics, compiler });
}

test('TCP event routes preserve native acknowledgement semantics', async () => {
  const routes = router();
  routes.event('echo', async (request) => ({ payload: request.payload })).ack('required');
  const events = new FakeTcpEventRuntime();
  routes.attach(events);
  let ack = null;
  await events.receive('echo', new FakeSocket('tcp-1'), { a: 1 }, (value) => { ack = value; });
  assert.deepEqual(ack, { payload: { a: 1 } });
});

test('TCP RPC routes attach to the native radix-style runtime', async () => {
  const routes = router();
  routes.get('/users/:id', async (request) => ({ id: request.params.id })).name('tcp.users.show');
  const rpc = new FakeTcpRpcRuntime();
  routes.attach(rpc);
  const nativeRoute = rpc.find('GET', '/users/:id');
  assert.ok(nativeRoute);
  const response = new FakeTcpRpcResponse();
  await nativeRoute.handler({ method: 'GET', path: '/users/42', params: { id: '42' }, body: null }, response);
  assert.deepEqual(response.body, { id: '42' });
});

test('TCP composite runtime supports RPC and event routing together', async () => {
  const routes = router();
  routes.get('/health', async () => ({ ok: true }));
  routes.event('health', async () => ({ ok: true })).ack('required');
  const runtime = { rpc: new FakeTcpRpcRuntime(), events: new FakeTcpEventRuntime() };
  routes.attach(runtime);
  assert.equal(routes.health().bridge.rpc, true);
  assert.equal(routes.health().bridge.events, true);
});
