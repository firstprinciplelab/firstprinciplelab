'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RouteMetrics from '../../src/routes/core/RouteMetrics.js';
import MiddlewareResolver from '../../src/routes/core/MiddlewareResolver.js';
import MiddlewarePipeline from '../../src/routes/core/MiddlewarePipeline.js';
import ControllerActionResolver from '../../src/routes/core/ControllerActionResolver.js';
import RouteCompiler from '../../src/routes/core/RouteCompiler.js';
import WsRouter from '../../src/routes/ws/WsRouter.js';
import { FakeSocket, FakeWsRuntime, TestContainer } from './helpers.js';

function router() {
  const container = new TestContainer();
  const metrics = new RouteMetrics();
  const resolver = new MiddlewareResolver({ container });
  const pipeline = new MiddlewarePipeline({ resolver, metrics });
  const controllers = new ControllerActionResolver({ container, metrics });
  const compiler = new RouteCompiler({ container, metrics, controllerResolver: controllers, middlewareResolver: resolver, middlewarePipeline: pipeline });
  return new WsRouter({ container, metrics, compiler });
}

test('WebSocket exact events dispatch with acknowledgement', async () => {
  const routes = router();
  routes.event('chat:send', async (request) => ({ echoed: request.payload.text })).name('ws.chat.send').ack('required');
  const runtime = new FakeWsRuntime();
  routes.attach(runtime);
  const socket = new FakeSocket();
  runtime.of('/').connect(socket);
  let ack = null;
  socket.receive('chat:send', { text: 'hello' }, (value) => { ack = value; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(ack, { echoed: 'hello' });
});

test('WebSocket parameterized events use one wildcard listener', async () => {
  const routes = router();
  routes.event('room/:room/message', async (request) => ({ room: request.params.room })).ack('required');
  const runtime = new FakeWsRuntime();
  routes.attach(runtime);
  const socket = new FakeSocket();
  runtime.of('/').connect(socket);
  let ack = null;
  socket.receive('room/general/message', {}, (value) => { ack = value; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(ack, { room: 'general' });
  assert.equal(socket._any.size, 1);
});
