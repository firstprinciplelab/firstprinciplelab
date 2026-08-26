'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import RawNodeServer from '../core/Server.js';
import ExpressSkin from '../skins/express/index.js';
import RadixRouter from '../skins/express/Router.js';
import RpcClient from '../client/RpcClient.js';

test('radix router prioritizes static, constrained parameters, and catch-all wildcards', () => {
  const router = new RadixRouter();
  router.insert('GET', '/files/static', () => 'static').name('files.static');
  router.insert('GET', '/files/:id', () => 'id').where('id', /^\d+$/).name('files.id');
  router.insert('GET', '/files/*path', () => 'wild').name('files.wild');
  assert.equal(router.lookup('GET', '/files/static').route.routeName, 'files.static');
  assert.equal(router.lookup('GET', '/files/42').route.routeName, 'files.id');
  assert.equal(router.lookup('GET', '/files/a/b/c').params.path, 'a/b/c');
  assert.equal(router.url('files.wild', { path: 'a/b' }), '/files/a/b');
  assert.throws(() => router.insert('GET', '/files/static', () => {}), /Duplicate TCP route/);
});

test('ExpressSkin awaits middleware and returns correlated RPC responses', async () => {
  const skin = new ExpressSkin({ profile: 'enterprise', observability: { enabled: true } });
  const order = [];
  skin.use(async (_req, _res, next) => { order.push('before'); await new Promise((resolve) => setTimeout(resolve, 15)); await next(); order.push('after'); });
  skin.get('/users/:id', async (req, res) => { order.push('handler'); await res.jsonAsync({ id: req.params.id }); }).name('users.show');
  const server = new RawNodeServer(skin, { profile: 'enterprise', host: '127.0.0.1', port: 0 });
  await server.listenAsync(0, '127.0.0.1');
  const client = new RpcClient('127.0.0.1', server.address().port, { requestTimeoutMs: 3000 });
  try {
    await client.connectAsync();
    const response = await client.get('/users/77');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { id: '77' });
    assert.deepEqual(order, ['before', 'handler', 'after']);
    const missing = await client.get('/missing');
    assert.equal(missing.status, 404);
  } finally { await client.close(); await server.close({ graceful: true }); }
});

test('sendFile returns a real 404 and streams existing files with backpressure-aware frames', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rawnode-tcp-file-'));
  const file = path.join(root, 'sample.txt');
  await writeFile(file, 'streamed-content');
  const skin = new ExpressSkin({ profile: 'enterprise' });
  skin.get('/missing', async (_req, res) => { await res.sendFile(path.join(root, 'none.txt')); });
  skin.get('/file', async (_req, res) => { await res.sendFile(file, { chunkSize: 4 }); });
  const server = new RawNodeServer(skin, { profile: 'enterprise', host: '127.0.0.1', port: 0 });
  await server.listenAsync(0, '127.0.0.1');
  const client = new RpcClient('127.0.0.1', server.address().port, { requestTimeoutMs: 3000 });
  try {
    await client.connectAsync();
    const missing = await client.get('/missing');
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.body, { error: 'Not Found' });
    const packets = [];
    const frames = [];
    let resolveStreamEnd;
    const streamEnd = new Promise((resolve) => { resolveStreamEnd = resolve; });
    client.on('packet', (packet) => {
      packets.push(packet);
      if (packet.body?.type === 'stream-end') resolveStreamEnd(packet);
    });
    client.on('frame', (type, body) => frames.push([type, Buffer.from(body)]));
    const initial = await client.get('/file');
    assert.equal(initial.body.type, 'stream-start');
    let streamTimeout;
    try {
      await Promise.race([
        streamEnd,
        new Promise((_, reject) => { streamTimeout = setTimeout(() => reject(new Error('stream-end timeout')), 3000); }),
      ]);
    } finally {
      if (streamTimeout) clearTimeout(streamTimeout);
    }
    assert.equal(Buffer.concat(frames.map((entry) => entry[1])).toString(), 'streamed-content');
    assert.ok(packets.some((packet) => packet.body?.type === 'stream-end'));
  } finally { await client.close(); await server.close({ graceful: true }); }
});
