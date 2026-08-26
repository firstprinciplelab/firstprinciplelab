'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('metrics use bounded route labels and expose Prometheus-compatible counters', async () => {
  const app = rawnodeHttp({ profile: 'enterprise', metrics: { maxRouteLabels: 16 } });
  app.get('/users/:id', (req, res) => res.json({ id: req.params.id })).name('users.show');
  app.get('/failure', () => { throw new Error('boom'); }).name('failure');
  const runtime = await startApp(app);
  try {
    await runtime.request({ path: '/users/1' });
    await runtime.request({ path: '/users/2' });
    await runtime.request({ path: '/failure', headers: { accept: 'application/json' } });
    const snapshot = app.metrics();
    assert.equal(snapshot.requestsTotal, 3);
    assert.equal(snapshot.routes['users.show'], 2);
    assert.equal(snapshot.routes.failure, 1);
    assert.equal(snapshot.errorsTotal, 1);
    assert.equal(snapshot.activeRequests, 0);
    const text = app.metrics('prometheus');
    assert.match(text, /rawnode_http_requests_total 3/);
    assert.match(text, /rawnode_http_routes_total\{route="users\.show"\} 2/);
  } finally { await runtime.close(); }
});
