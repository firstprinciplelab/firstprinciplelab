'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import rawnodeHttp from '../../src/index.js';
import { startApp } from '../helpers/http.js';

test('JSON parser supports vendor JSON, raw body verification and strict errors', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  let verified = false;
  app.use(rawnodeHttp.json({ rawBody: true, strict: true, verify(_req, _res, buffer) { verified = buffer.length > 0; } }));
  app.post('/json', (req, res) => res.json({ body: req.body, raw: req.rawBody.toString('utf8') }));
  const runtime = await startApp(app);
  try {
    const valid = await runtime.request({ method: 'POST', path: '/json', headers: { 'content-type': 'application/vnd.api+json' }, body: '{"ok":true}' });
    assert.equal(valid.status, 200);
    assert.deepEqual(valid.json(), { body: { ok: true }, raw: '{"ok":true}' });
    assert.equal(verified, true);

    const invalid = await runtime.request({ method: 'POST', path: '/json', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: '{bad' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json().code, 'HTTP_INVALID_JSON');

    const primitive = await runtime.request({ method: 'POST', path: '/json', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: '1' });
    assert.equal(primitive.status, 400);
    assert.equal(primitive.json().code, 'HTTP_JSON_STRICT');
  } finally { await runtime.close(); }
});

test('large JSON can be parsed through the bounded worker pool', async () => {
  const app = rawnodeHttp();
  app.use(rawnodeHttp.json({ worker: { enabled: true, thresholdBytes: 1, size: 1, maxPending: 8 } }));
  app.post('/worker', (req, res) => res.json({ count: req.body.items.length, last: req.body.items.at(-1) }));
  const runtime = await startApp(app);
  try {
    const payload = JSON.stringify({ items: Array.from({ length: 2_000 }, (_, i) => i) });
    const response = await runtime.request({ method: 'POST', path: '/worker', headers: { 'content-type': 'application/json' }, body: payload });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json(), { count: 2_000, last: 1_999 });
  } finally { await runtime.close(); }
});

test('body reader enforces declared and streamed byte limits without destroying clean error responses', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(rawnodeHttp.json({ limit: '16b' }));
  app.post('/limited', (req, res) => res.json(req.body));
  const runtime = await startApp(app);
  try {
    const declared = await runtime.request({ method: 'POST', path: '/limited', headers: { 'content-type': 'application/json', accept: 'application/json', 'content-length': '100' }, body: 'x'.repeat(100) });
    assert.equal(declared.status, 413);
    assert.equal(declared.json().code, 'HTTP_BODY_COMPRESSED_LIMIT');

    const streamed = await runtime.request({ method: 'POST', path: '/limited', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ value: 'this is larger than sixteen bytes' }) });
    assert.equal(streamed.status, 413);
    assert.ok(['HTTP_BODY_LIMIT', 'HTTP_BODY_COMPRESSED_LIMIT'].includes(streamed.json().code));
  } finally { await runtime.close(); }
});

test('compressed JSON request bodies support gzip, deflate and Brotli with decompressed limits', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.use(rawnodeHttp.json({ limit: '4kb', compressedLimit: '4kb' }));
  app.post('/compressed', (req, res) => res.json(req.body));
  const runtime = await startApp(app);
  try {
    const source = Buffer.from(JSON.stringify({ message: 'compressed' }));
    const variants = [
      ['gzip', zlib.gzipSync(source)],
      ['deflate', zlib.deflateSync(source)],
      ['br', zlib.brotliCompressSync(source)],
    ];
    for (const [encoding, body] of variants) {
      const response = await runtime.request({ method: 'POST', path: '/compressed', headers: { 'content-type': 'application/json', 'content-encoding': encoding }, body });
      assert.equal(response.status, 200, encoding);
      assert.deepEqual(response.json(), { message: 'compressed' });
    }

    const invalid = await runtime.request({ method: 'POST', path: '/compressed', headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', accept: 'application/json' }, body: 'not-gzip' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json().code, 'HTTP_BODY_DECOMPRESSION_FAILED');
  } finally { await runtime.close(); }
});

test('text, raw and URL-encoded parsers are content-type selective and bounded', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.post('/text', rawnodeHttp.text({ limit: '1kb' }), (req, res) => res.json({ value: req.body }));
  app.post('/raw', rawnodeHttp.raw({ type: 'application/octet-stream' }), (req, res) => res.json({ hex: req.body.toString('hex') }));
  app.post('/form', rawnodeHttp.urlencoded({ parameterLimit: 2, maxValueBytes: 8 }), (req, res) => res.json(req.body));
  const runtime = await startApp(app);
  try {
    assert.deepEqual((await runtime.request({ method: 'POST', path: '/text', headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'hello' })).json(), { value: 'hello' });
    assert.deepEqual((await runtime.request({ method: 'POST', path: '/raw', headers: { 'content-type': 'application/octet-stream' }, body: Buffer.from([0, 1, 255]) })).json(), { hex: '0001ff' });
    assert.deepEqual((await runtime.request({ method: 'POST', path: '/form', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'a=1&b=2' })).json(), { a: '1', b: '2' });
    const tooMany = await runtime.request({ method: 'POST', path: '/form', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'a=1&b=2&c=3' });
    assert.equal(tooMany.status, 400);
    assert.equal(tooMany.json().code, 'HTTP_FORM_PARAMETER_LIMIT');
    const tooLarge = await runtime.request({ method: 'POST', path: '/form', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: 'a=123456789' });
    assert.equal(tooLarge.status, 400);
    assert.equal(tooLarge.json().code, 'HTTP_FORM_VALUE_LIMIT');
  } finally { await runtime.close(); }
});

test('NDJSON parser validates records and supports streaming callbacks', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  const seen = [];
  app.post('/collect', rawnodeHttp.ndjson(), (req, res) => res.json(req.body));
  app.post('/stream', rawnodeHttp.ndjson({ onRecord(value, index) { seen.push([index, value]); } }), (_req, res) => res.status(204).end());
  const runtime = await startApp(app);
  try {
    const payload = '{"id":1}\n\n{"id":2}\r\n';
    assert.deepEqual((await runtime.request({ method: 'POST', path: '/collect', headers: { 'content-type': 'application/x-ndjson' }, body: payload })).json(), [{ id: 1 }, { id: 2 }]);
    assert.equal((await runtime.request({ method: 'POST', path: '/stream', headers: { 'content-type': 'application/ndjson' }, body: payload })).status, 204);
    assert.deepEqual(seen, [[0, { id: 1 }], [1, { id: 2 }]]);
    const invalid = await runtime.request({ method: 'POST', path: '/collect', headers: { 'content-type': 'application/x-ndjson', accept: 'application/json' }, body: '{"ok":1}\nnope\n' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json().details.line, 2);
  } finally { await runtime.close(); }
});

test('a request body cannot be consumed by two parsers', async () => {
  const app = rawnodeHttp({ profile: 'safe', env: 'production' });
  app.post('/double', rawnodeHttp.raw({ type: 'application/json' }), rawnodeHttp.json(), (req, res) => res.json(req.body));
  const runtime = await startApp(app);
  try {
    const response = await runtime.request({ method: 'POST', path: '/double', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: '{"ok":true}' });
    assert.equal(response.status, 400);
    assert.equal(response.json().code, 'HTTP_BODY_ALREADY_CONSUMED');
  } finally { await runtime.close(); }
});
