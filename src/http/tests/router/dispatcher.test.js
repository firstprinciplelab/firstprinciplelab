'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp from '../../src/index.js';
import { startApp, sleep } from '../helpers/http.js';

test('ordinary next() advances exactly once to the next route handler', async () => {
  const app = rawnodeHttp();
  const calls = [];
  app.get('/next', (req, res, next) => { calls.push('one'); next(); }, (req, res) => { calls.push('two'); res.send('ok'); });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/next' });
    assert.equal(response.status, 200);
    assert.equal(response.body, 'ok');
    assert.deepEqual(calls, ['one', 'two']);
  } finally { await runtime.close(); }
});

test('route errors pass through four-argument route and application handlers', async () => {
  const app = rawnodeHttp({ env: 'production' });
  const calls = [];
  app.get('/route-error', (_req, _res, next) => next(new Error('boom')), (error, _req, res, _next) => {
    calls.push(error.message);
    res.status(418).send('handled');
  });
  app.get('/app-error', () => { throw Object.assign(new Error('bad input'), { status: 400, expose: true }); });
  const runtime = await startApp(app);
  try {
    const local = await runtime.request({ path: '/route-error' });
    assert.equal(local.status, 418);
    assert.equal(local.body, 'handled');
    assert.deepEqual(calls, ['boom']);

    const global = await runtime.request({ path: '/app-error', headers: { accept: 'application/json' } });
    assert.equal(global.status, 400);
    assert.equal(global.json().error, 'bad input');
  } finally { await runtime.close(); }
});

test('synchronous and asynchronous parameter callbacks are exactly-once and ordered', async () => {
  const app = rawnodeHttp();
  const calls = [];
  app.param('id', (req, _res, next, value, name) => { calls.push(`sync:${name}:${value}`); req.loaded = Number(value); next(); });
  app.param('id', async (req, _res, next) => { await sleep(2); calls.push('async'); req.loaded++; next(); });
  app.get('/items/:id', (req, res) => res.json({ id: req.params.id, loaded: req.loaded }));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/items/41' });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json(), { id: '41', loaded: 42 });
    assert.deepEqual(calls, ['sync:id:41', 'async']);
  } finally { await runtime.close(); }
});

test('next(route) skips remaining handlers and next(router) exits a mounted router', async () => {
  const app = rawnodeHttp();
  const child = rawnodeHttp.Router({ mergeParams: true });
  const calls = [];

  app.get('/skip', (_req, _res, next) => { calls.push('first'); next('route'); }, () => { calls.push('never'); });
  app.get('/skip', (_req, res) => { calls.push('second'); res.send('done'); });

  child.get('/leave', (_req, _res, next) => { calls.push('child'); next('router'); });
  child.get('/leave', () => { calls.push('child-never'); });
  app.use('/api/:version', child);
  app.get('/api/:version/leave', (req, res) => { calls.push(`parent:${req.params.version}`); res.send('parent'); });

  const runtime = await startApp(app);
  try {
    const skipped = await runtime.request({ path: '/skip' });
    assert.equal(skipped.body, 'done');
    const exited = await runtime.request({ path: '/api/v1/leave' });
    assert.equal(exited.body, 'parent');
    assert.deepEqual(calls, ['first', 'second', 'child', 'parent:v1']);
  } finally { await runtime.close(); }
});

test('double next is contained and diagnosed rather than dispatching twice', async () => {
  const app = rawnodeHttp({ router: { diagnosticLimit: 32 } });
  let terminal = 0;
  app.get('/double', (_req, _res, next) => { next(); next(); }, (_req, res) => { terminal++; res.send('ok'); });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/double' });
    assert.equal(response.body, 'ok');
    assert.equal(terminal, 1);
    assert.ok(app.diagnostics().router.some((entry) => entry.type === 'double-next'));
  } finally { await runtime.close(); }
});

test('a rejection after next() is treated as a late error without corrupting the response', async () => {
  const app = rawnodeHttp({ router: { diagnosticLimit: 32 } });
  app.get('/late', async (_req, _res, next) => {
    next();
    await sleep(2);
    throw new Error('late failure');
  }, (_req, res) => res.send('ok'));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/late' });
    assert.equal(response.status, 200);
    assert.equal(response.body, 'ok');
    await sleep(10);
    assert.ok(app.diagnostics().router.some((entry) => entry.type === 'late-handler-error'));
  } finally { await runtime.close(); }
});
