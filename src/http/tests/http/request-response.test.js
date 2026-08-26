'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('request URL, query, cookies, input selection and header helpers are lazy and safe', async () => {
  const app = rawnodeHttp({ settings: { 'query max keys': 3 } });
  app.use(rawnodeHttp.json());
  app.post('/inspect/:id', (req, res) => {
    res.json({
      path: req.path,
      query: req.query,
      cookies: req.cookies,
      input: req.input('name'),
      only: req.only('id', 'name', 'q'),
      except: req.except('skip'),
      xhr: req.xhr,
      type: req.is('json'),
    });
  });
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({
      method: 'POST',
      path: '/inspect/7?q=one&a=1&b=2&ignored=3',
      headers: {
        'content-type': 'application/json',
        cookie: 'theme=dark; encoded=hello%20world; __proto__=bad',
        'x-requested-with': 'XMLHttpRequest',
      },
      body: JSON.stringify({ name: 'Ada', skip: true }),
    });
    const body = response.json();
    assert.equal(body.path, '/inspect/7');
    assert.deepEqual(body.query, { q: 'one', a: '1', b: '2' });
    assert.deepEqual(body.cookies, { theme: 'dark', encoded: 'hello world' });
    assert.equal(body.input, 'Ada');
    assert.deepEqual(body.only, { id: '7', name: 'Ada', q: 'one' });
    assert.deepEqual(body.except, { id: '7', q: 'one', a: '1', b: '2', name: 'Ada' });
    assert.equal(body.xhr, true);
    assert.equal(body.type, 'application/json');
  } finally { await runtime.close(); }
});

test('Accept, language and encoding negotiation respects quality weights', async () => {
  const app = rawnodeHttp();
  app.get('/accept', (req, res) => res.json({
    type: req.accepts('html', 'json', 'text'),
    language: req.acceptsLanguages('en-US', 'fr'),
    encoding: req.acceptsEncodings('br', 'gzip'),
  }));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({
      path: '/accept',
      headers: {
        accept: 'text/html;q=0.2, application/json;q=0.9, text/plain;q=0.5',
        'accept-language': 'fr;q=0.8, en-US;q=0.9',
        'accept-encoding': 'gzip;q=0.4, br;q=1',
      },
    });
    assert.deepEqual(response.json(), { type: 'application/json', language: 'en-US', encoding: 'br' });
  } finally { await runtime.close(); }
});

test('trusted proxy settings control protocol, host and IP derivation', async () => {
  const app = rawnodeHttp({ settings: { 'trust proxy': true } });
  app.get('/proxy', (req, res) => res.json({ protocol: req.protocol, secure: req.secure, hostname: req.hostname, ip: req.ip, ips: req.ips }));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({
      path: '/proxy',
      headers: {
        host: 'internal.local:3000',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'api.example.com:443',
        'x-forwarded-for': '203.0.113.9, 10.0.0.2',
      },
    });
    const body = response.json();
    assert.equal(body.protocol, 'https');
    assert.equal(body.secure, true);
    assert.equal(body.hostname, 'api.example.com');
    assert.equal(body.ip, '203.0.113.9');
    assert.deepEqual(body.ips.slice(0, 2), ['203.0.113.9', '10.0.0.2']);
  } finally { await runtime.close(); }
});

test('response send/json/status/header helpers preserve chainability and body semantics', async () => {
  const app = rawnodeHttp({ settings: { json: { bigint: 'string' } } });
  app.get('/json', (_req, res) => res.status(201).set({ 'X-One': '1' }).append('X-List', 'a').append('X-List', 'b').json({ ok: true, id: 9n }));
  app.get('/buffer', (_req, res) => res.send(Buffer.from('bytes')));
  app.get('/empty', (_req, res) => res.status(204).send('ignored'));
  app.get('/reset', (_req, res) => res.status(205).send('ignored'));
  app.get('/status', (_req, res) => res.sendStatus(418));
  const runtime = await startApp(app);
  try {
    const json = await runtime.request({ path: '/json' });
    assert.equal(json.status, 201);
    assert.equal(json.headers['x-one'], '1');
    assert.equal(json.headers['x-list'], 'a, b');
    assert.deepEqual(json.json(), { ok: true, id: '9' });
    assert.equal((await runtime.request({ path: '/buffer' })).body, 'bytes');
    for (const path of ['/empty', '/reset']) {
      const response = await runtime.request({ path });
      assert.equal(response.body, '');
      assert.equal(response.headers['content-type'], undefined);
    }
    assert.equal((await runtime.request({ path: '/status' })).body, "I'm a Teapot");
  } finally { await runtime.close(); }
});

test('format(), redirect(), cookies and cache helpers are fluent', async () => {
  const app = rawnodeHttp();
  app.get('/format', (_req, res) => res.format({
    html() { this.send('<b>html</b>'); },
    json() { this.json({ kind: 'json' }); },
    text() { this.send('text'); },
  }));
  app.get('/redirect', (_req, res) => res.cookie('sid', 'a b', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 2_000 }).cache({ private: true, maxAge: 5_000 }).redirect(307, '/target'));
  const runtime = await startApp(app);
  try {
    const formatted = await runtime.request({ path: '/format', headers: { accept: 'application/json' } });
    assert.deepEqual(formatted.json(), { kind: 'json' });
    assert.match(formatted.headers.vary, /Accept/);
    const redirected = await runtime.request({ path: '/redirect' });
    assert.equal(redirected.status, 307);
    assert.equal(redirected.headers.location, '/target');
    assert.match(redirected.headers['set-cookie'][0], /sid=a%20b/);
    assert.match(redirected.headers['set-cookie'][0], /HttpOnly/);
    assert.match(redirected.headers['cache-control'], /private/);
  } finally { await runtime.close(); }
});

test('stream, NDJSON and SSE response helpers honor backpressure-compatible APIs', async () => {
  const app = rawnodeHttp();
  app.get('/stream', async (_req, res) => { await res.sendStream(Readable.from(['a', 'b', 'c']), { type: 'text/plain' }); });
  app.get('/ndjson', async (_req, res) => { await res.ndjson([{ id: 1 }, { id: 2 }]); });
  app.get('/sse', async (_req, res) => { const events = res.sse({ retry: 1000 }); await events.event('ready', { ok: true }, { id: '1' }); events.close(); });
  const runtime = await startApp(app);
  try {
    assert.equal((await runtime.request({ path: '/stream' })).body, 'abc');
    assert.equal((await runtime.request({ path: '/ndjson' })).body, '{"id":1}\n{"id":2}\n');
    const sse = await runtime.request({ path: '/sse' });
    assert.match(sse.headers['content-type'], /text\/event-stream/);
    assert.match(sse.body, /retry: 1000/);
    assert.match(sse.body, /event: ready/);
    assert.match(sse.body, /data: \{"ok":true\}/);
  } finally { await runtime.close(); }
});
