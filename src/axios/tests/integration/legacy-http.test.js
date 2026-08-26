'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Axios = require('../../index.cjs');

async function fixture() {
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ method: req.method, body }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

test('legacy uppercase and lowercase methods preserve data-only promises, events, and callbacks', async () => {
  const { server, url } = await fixture();
  const axios = new Axios();
  try {
    let emitted = null;
    axios.on('GET', (value) => { emitted = value; });
    let callback = null;
    const get = await axios.GET(url, (error, data, chunks) => { callback = { error, data, chunks }; });
    assert.equal(get.method, 'GET');
    assert.deepEqual(emitted, get);
    assert.equal(callback.error, null);
    assert.ok(Array.isArray(callback.chunks));

    let postCallback = null;
    const post = await axios.post(url, { a: 1 }, (error, data, raw) => { postCallback = { error, data, raw }; });
    assert.deepEqual(post.body, { a: 1 });
    assert.equal(postCallback.error, null);
    assert.equal(typeof postCallback.raw, 'string');
  } finally {
    await axios.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
