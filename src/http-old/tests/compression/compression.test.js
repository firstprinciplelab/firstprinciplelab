'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliDecompress, gunzip } from 'node:zlib';
import { promisify } from 'node:util';
import rawnodeHttp, { parseAcceptEncoding, pickEncoding } from '../../src/index.js';
import { startApp } from '../helpers/http.js';

const gunzipAsync = promisify(gunzip);
const brotliDecompressAsync = promisify(brotliDecompress);
const LARGE = 'rawnode-enterprise-'.repeat(512);

async function decode(response) {
  if (response.headers['content-encoding'] === 'br') return (await brotliDecompressAsync(response.buffer)).toString();
  if (response.headers['content-encoding'] === 'gzip') return (await gunzipAsync(response.buffer)).toString();
  return response.body;
}

test('Accept-Encoding parser and selector honor quality weights, wildcards and disabled encodings', () => {
  assert.deepEqual(parseAcceptEncoding('gzip;q=0.4, br;q=1, *;q=0.1').map(({ token, q }) => [token, q]), [
    ['br', 1], ['gzip', 0.4], ['*', 0.1],
  ]);
  assert.equal(pickEncoding('gzip;q=0.4, br;q=1'), 'br');
  assert.equal(pickEncoding('br;q=0, gzip;q=0.8'), 'gzip');
  assert.equal(pickEncoding('br;q=0, gzip;q=0'), null);
  assert.equal(pickEncoding('*;q=0.5'), 'br');
});

test('compression negotiates Brotli and gzip, removes length, varies correctly and reports metrics', async () => {
  const metrics = [];
  const app = rawnodeHttp();
  app.use(rawnodeHttp.compress({ minBytes: 128, onMetric: (metric) => metrics.push(metric) }));
  app.get('/large', (_req, res) => res.type('text/plain').send(LARGE));
  const runtime = await startApp(app);
  try {
    const br = await runtime.request({ path: '/large', headers: { 'accept-encoding': 'gzip;q=0.5, br;q=1' } });
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.equal(br.headers['content-length'], undefined);
    assert.match(br.headers.vary, /Accept-Encoding/i);
    assert.equal(await decode(br), LARGE);

    const gz = await runtime.request({ path: '/large', headers: { 'accept-encoding': 'br;q=0, gzip;q=1' } });
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.equal(await decode(gz), LARGE);

    assert.equal(metrics.length, 2);
    assert.equal(metrics[0].inputBytes, Buffer.byteLength(LARGE));
    assert.ok(metrics[0].outputBytes > 0);
    assert.ok(metrics[0].savedBytes > 0);
  } finally { await runtime.close(); }
});

test('threshold applies to buffered and streamed responses', async () => {
  const app = rawnodeHttp();
  app.use(rawnodeHttp.compress({ minBytes: 128 }));
  app.get('/buffered', (_req, res) => res.type('text/plain').send('small'));
  app.get('/streamed', (_req, res) => {
    res.type('text/plain');
    res.write('tiny');
    res.end();
  });
  const runtime = await startApp(app);
  try {
    const buffered = await runtime.request({ path: '/buffered', headers: { 'accept-encoding': 'br' } });
    assert.equal(buffered.headers['content-encoding'], undefined);
    assert.equal(buffered.body, 'small');

    const streamed = await runtime.request({ path: '/streamed', headers: { 'accept-encoding': 'br' } });
    assert.equal(streamed.headers['content-encoding'], undefined);
    assert.equal(streamed.body, 'tiny');
  } finally { await runtime.close(); }
});

test('compression skips no-transform, pre-encoded, ranged, no-body, HEAD and SSE responses', async () => {
  const app = rawnodeHttp();
  app.use(rawnodeHttp.compress({ minBytes: 0 }));
  app.get('/no-transform', (_req, res) => res.set('Cache-Control', 'public, no-transform').type('text/plain').send(LARGE));
  app.get('/encoded', (_req, res) => res.set('Content-Encoding', 'custom').type('text/plain').send(LARGE));
  app.get('/range', (_req, res) => res.status(206).set('Content-Range', `bytes 0-${LARGE.length - 1}/${LARGE.length}`).type('text/plain').send(LARGE));
  app.get('/empty', (_req, res) => res.noContent());
  app.get('/head', (_req, res) => res.type('text/plain').send(LARGE));
  app.get('/events', (_req, res) => {
    const stream = res.sse();
    stream.send({ ok: true }).then(() => stream.close());
  });
  const runtime = await startApp(app);
  try {
    for (const path of ['/no-transform', '/encoded', '/range', '/empty']) {
      const response = await runtime.request({ path, headers: { 'accept-encoding': 'br' } });
      assert.notEqual(response.headers['content-encoding'], 'br', path);
    }
    const head = await runtime.request({ method: 'HEAD', path: '/head', headers: { 'accept-encoding': 'br' } });
    assert.equal(head.headers['content-encoding'], undefined);
    const events = await runtime.request({ path: '/events', headers: { 'accept-encoding': 'br' } });
    assert.equal(events.headers['content-encoding'], undefined);
    assert.match(events.headers['content-type'], /text\/event-stream/);
    assert.match(events.body, /data: \{"ok":true\}/);
  } finally { await runtime.close(); }
});

test('identity negotiation returns 406 only when every representation is forbidden', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(rawnodeHttp.compress({ minBytes: 0 }));
  app.get('/', (_req, res) => res.type('text/plain').send(LARGE));
  const runtime = await startApp(app);
  try {
    const identity = await runtime.request({ path: '/', headers: { 'accept-encoding': 'br;q=0, gzip;q=0' } });
    assert.equal(identity.status, 200);
    assert.equal(identity.headers['content-encoding'], undefined);

    const rejected = await runtime.request({ path: '/', headers: { 'accept-encoding': 'br;q=0, gzip;q=0, identity;q=0', accept: 'application/json' } });
    assert.equal(rejected.status, 406);
    assert.equal(rejected.json().code, 'HTTP_ENCODING_NOT_ACCEPTABLE');
  } finally { await runtime.close(); }
});

test('strong ETags are weakened when the selected representation is compressed', async () => {
  const app = rawnodeHttp();
  app.use(rawnodeHttp.compress({ minBytes: 0 }));
  app.get('/', (_req, res) => res.etag('"strong"').type('text/plain').send(LARGE));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ path: '/', headers: { 'accept-encoding': 'gzip' } });
    assert.equal(response.headers.etag, 'W/"strong"');
  } finally { await runtime.close(); }
});
