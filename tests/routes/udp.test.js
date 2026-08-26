'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import RouteMetrics from '../../src/routes/core/RouteMetrics.js';
import MiddlewareResolver from '../../src/routes/core/MiddlewareResolver.js';
import MiddlewarePipeline from '../../src/routes/core/MiddlewarePipeline.js';
import ControllerActionResolver from '../../src/routes/core/ControllerActionResolver.js';
import RouteCompiler from '../../src/routes/core/RouteCompiler.js';
import UdpRouter from '../../src/routes/udp/UdpRouter.js';
import { FakeUdpRuntime, TestContainer } from './helpers.js';

function router() {
  const container = new TestContainer();
  const metrics = new RouteMetrics();
  const resolver = new MiddlewareResolver({ container });
  const pipeline = new MiddlewarePipeline({ resolver, metrics });
  const controllers = new ControllerActionResolver({ container, metrics });
  const compiler = new RouteCompiler({ container, metrics, controllerResolver: controllers, middlewareResolver: resolver, middlewarePipeline: pipeline });
  return new UdpRouter({ container, metrics, compiler });
}

test('UDP exact routes preserve reliability and one-response semantics', async () => {
  const routes = router();
  routes.route('ping', async () => ({ pong: true })).reliability('reliable').response('required');
  const runtime = new FakeUdpRuntime();
  routes.attach(runtime);
  const result = await runtime.receive('ping', { sequence: 1 });
  assert.deepEqual(result.output, [{ type: 'reply', data: { pong: true }, reliable: true }]);
});

test('UDP parameterized routes dispatch only on native route miss', async () => {
  const routes = router();
  routes.group({ prefix: 'device' }, (group) => {
    group.route(':id.telemetry', async (request) => ({ id: request.params.id })).response('required');
  });
  const runtime = new FakeUdpRuntime();
  routes.attach(runtime);
  const result = await runtime.receive('device.sensor-7.telemetry', { temperature: 20 });
  assert.deepEqual(result.output[0].data, { id: 'sensor-7' });
});
