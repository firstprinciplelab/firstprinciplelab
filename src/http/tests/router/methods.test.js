'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('safe profiles synthesize OPTIONS and standards-compliant 405 responses', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.get('/records/:id', (req, res) => res.send(req.params.id)).whereNumber('id');
  app.post('/records/:id', (_req, res) => res.status(201).end()).whereNumber('id');
  const runtime = await startApp(app);
  try {
    const options = await runtime.request({ method: 'OPTIONS', path: '/records/42' });
    assert.equal(options.status, 204);
    assert.equal(options.body, '');
    assert.deepEqual(new Set(options.headers.allow.split(/,\s*/)), new Set(['GET', 'HEAD', 'POST', 'OPTIONS']));

    const rejected = await runtime.request({ method: 'DELETE', path: '/records/42', headers: { accept: 'application/json' } });
    assert.equal(rejected.status, 405);
    assert.equal(rejected.json().code, 'METHOD_NOT_ALLOWED');
    assert.match(rejected.headers.allow, /GET/);
    assert.match(rejected.headers.allow, /POST/);

    // The path exists structurally, but its parameter constraint does not.
    const constrained = await runtime.request({ method: 'DELETE', path: '/records/nope', headers: { accept: 'application/json' } });
    assert.equal(constrained.status, 404);
  } finally { await runtime.close(); }
});

test('compat profile preserves historical 404 behavior for method mismatches', async () => {
  const app = rawnodeHttp({ profile: 'compat' });
  app.get('/only-get', (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ method: 'POST', path: '/only-get', headers: { accept: 'application/json' } });
    assert.equal(response.status, 404);
    assert.equal(response.headers.allow, undefined);
  } finally { await runtime.close(); }
});

test('explicit OPTIONS routes retain registration semantics over automatic handling', async () => {
  const app = rawnodeHttp({ profile: 'safe' });
  app.get('/custom', (_req, res) => res.send('get'));
  app.options('/custom', (_req, res) => res.status(200).send('custom-options'));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ method: 'OPTIONS', path: '/custom' });
    assert.equal(response.status, 200);
    assert.equal(response.body, 'custom-options');
  } finally { await runtime.close(); }
});
