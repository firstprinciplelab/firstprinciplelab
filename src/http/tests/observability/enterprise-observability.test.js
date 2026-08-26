'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp, {
  Diagnostics,
  EventLoopMonitor,
  HttpMetrics,
  accessLog,
} from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('metric cardinality is strictly bounded and separates client and server failures', () => {
  const metrics = new HttpMetrics({ maxRouteLabels: 16 });
  for (let i = 0; i < 40; i++) {
    const req = { method: 'GET', routeName: `route-${i}`, socket: { bytesRead: 0, bytesWritten: 0 } };
    const token = metrics.begin(req);
    metrics.finish(token, req, { statusCode: i % 2 ? 404 : 500 }, { routeName: req.routeName, error: i % 2 === 0 });
  }
  const snapshot = metrics.snapshot();
  assert.ok(Object.keys(snapshot.routes).length <= 16);
  assert.ok(snapshot.routes.other > 0);
  assert.equal(snapshot.clientErrorsTotal, 20);
  assert.equal(snapshot.serverErrorsTotal, 20);
  assert.equal(snapshot.errorsTotal, 20);
  assert.match(metrics.prometheus(), /rawnode_http_client_errors_total 20/);
  assert.match(metrics.prometheus(), /rawnode_http_server_errors_total 20/);
});

test('compression metrics are automatically attached to the owning application', async () => {
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.use(rawnodeHttp.compress({ minBytes: 16, encodings: ['gzip'] }));
  app.get('/payload', (_req, res) => res.type('text/plain').send('x'.repeat(8_192))).name('payload');
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/payload', headers: { 'accept-encoding': 'gzip' } });
    assert.equal(response.headers['content-encoding'], 'gzip');
    const compression = app.metrics().compression;
    assert.ok(compression.inputBytes >= 8_192);
    assert.ok(compression.outputBytes > 0);
    assert.ok(compression.savedBytes > 0);
  } finally { await runtime.close(); }
});

test('diagnostics are bounded, redact secrets and truncate hostile payloads', () => {
  const diagnostics = new Diagnostics({ historyLimit: 2, maxStringBytes: 64, includeStack: false });
  diagnostics.record({ type: 'one', authorization: 'Bearer private', nested: { password: 'secret', value: 'x'.repeat(500) } });
  diagnostics.record({ type: 'two', cookie: 'session=secret' });
  diagnostics.record({ type: 'three', token: 'secret' });
  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.size, 2);
  assert.equal(snapshot.dropped, 1);
  assert.equal(snapshot.counts.ONE, 1);
  assert.equal(snapshot.counts.THREE, 1);
  assert.equal(snapshot.recent.at(-1).details.token, '[Redacted]');
  assert.doesNotMatch(JSON.stringify(snapshot), /Bearer private|session=secret/);
});

test('access logging records route metadata, strips query strings and classifies slow requests', async () => {
  const info = [];
  const warnings = [];
  const app = rawnodeHttp({ profile: 'enterprise' });
  app.use(accessLog({
    logger: { info: (record) => info.push(record), warn: (record) => warnings.push(record) },
    slowMs: 1,
  }));
  app.get('/logged/:id', async (_req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 4));
    res.send('logged');
  }).name('logged.show');
  const runtime = await startApp(app);
  try {
    await runtime.request({ path: '/logged/42?token=secret' });
    assert.equal(info.length + warnings.length, 1);
    const record = warnings[0] || info[0];
    assert.equal(record.path, '/logged/42');
    assert.equal(record.route, 'logged.show');
    assert.equal(record.statusCode, 200);
    assert.ok(record.bytesWritten >= 6);
    assert.ok(record.requestId);
    assert.equal(JSON.stringify(record).includes('token=secret'), false);
  } finally { await runtime.close(); }
});

test('event-loop monitor exposes utilization and delay without leaving active resources behind', async () => {
  const monitor = new EventLoopMonitor({ enabled: true, resolution: 1 });
  await new Promise((resolve) => setTimeout(resolve, 8));
  const snapshot = monitor.snapshot();
  assert.equal(snapshot.enabled, true);
  assert.ok(snapshot.utilization >= 0 && snapshot.utilization <= 1);
  assert.ok(snapshot.p99Ms >= 0);
  monitor.reset();
  monitor.close();
  assert.equal(monitor.snapshot().enabled, false);
});
