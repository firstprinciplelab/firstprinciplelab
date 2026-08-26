'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp, { HttpError, TooManyRequestsError } from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('production error boundary hides non-exposed failures and includes request correlation', async () => {
  const app = rawnodeHttp({ profile: 'enterprise', env: 'production' });
  app.get('/secret', () => { throw new Error('database password leaked'); });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/secret', headers: { accept: 'application/problem+json' } });
    assert.equal(response.status, 500);
    assert.match(response.headers['content-type'], /application\/problem\+json/);
    const body = response.json();
    assert.equal(body.detail, 'Internal Server Error');
    assert.ok(body.requestId);
    assert.doesNotMatch(JSON.stringify(body), /database password/);
  } finally { await runtime.close(); }
});

test('structured HTTP errors preserve status, headers, details and retry metadata', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.get('/limited', () => {
    throw new TooManyRequestsError('Slow down', { retryAfter: 12, headers: { 'X-Limit-Reason': 'burst' }, details: { bucket: 'api' } });
  });
  app.get('/custom', () => { throw new HttpError(422, 'Invalid record', { code: 'RECORD_INVALID', details: { field: 'name' } }); });
  const runtime = await startApp(app);
  try {
    const limited = await runtime.request({ path: '/limited', headers: { accept: 'application/json' } });
    assert.equal(limited.status, 429);
    assert.equal(limited.headers['retry-after'], '12');
    assert.equal(limited.headers['x-limit-reason'], 'burst');
    assert.equal(limited.json().code, 'HTTP_TOO_MANY_REQUESTS');
    const custom = await runtime.request({ path: '/custom', headers: { accept: 'application/json' } });
    assert.equal(custom.status, 422);
    assert.equal(custom.json().code, 'RECORD_INVALID');
    assert.deepEqual(custom.json().details, { field: 'name' });
  } finally { await runtime.close(); }
});

test('custom not-found and error renderers remain supported', async () => {
  const app = rawnodeHttp({
    onNotFound(req, res) { res.status(404).json({ custom: req.path }); },
    onError(error, _req, res) { res.status(error.status || 500).json({ customError: error.message }); },
  });
  app.get('/fail', () => { throw Object.assign(new Error('fail'), { status: 409 }); });
  const runtime = await startApp(app);
  try {
    assert.deepEqual((await runtime.request({ path: '/missing' })).json(), { custom: '/missing' });
    assert.deepEqual((await runtime.request({ path: '/fail' })).json(), { customError: 'fail' });
  } finally { await runtime.close(); }
});
