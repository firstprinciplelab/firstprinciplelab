'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import ProtocolRouteServiceProvider from '../../src/routes/providers/ProtocolRouteServiceProvider.js';
import { FakeWsRuntime, createTestApp } from './helpers.js';

test('Foundation provider reuses the exact WebSocket runtime and boots before Unified', async () => {
  const ws = new FakeWsRuntime();
  const routeConfig = {
    enabled: true,
    required: true,
    failFast: true,
    freeze: true,
    bootSummary: false,
    protocols: { http: false, ws: true, tcp: false, udp: false },
    files: { ws: { file: 'missing/ws.js', required: false } },
    commands: { enabled: false },
    readiness: { enabled: false },
  };
  const config = { get: (key) => key === 'routes' ? routeConfig : undefined };
  const app = createTestApp({ config, ws });
  const provider = new ProtocolRouteServiceProvider(app);
  provider.register();
  provider.init();
  const router = app.resolve('routes.ws');
  router.event('echo', async (request) => request.payload).ack('required');
  await provider.boot();
  assert.equal(app.resolve('routes.manager').runtimes.ws, ws);
  assert.equal(provider.health().ready, true);
  await provider.teardown();
  assert.equal(provider.health().live, false);
});
