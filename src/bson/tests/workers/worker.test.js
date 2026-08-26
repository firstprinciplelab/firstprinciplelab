'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const BSON = require('../../index.cjs');

test('worker codec roundtrips plain values and BSON wrappers', async () => {
  const runtime = BSON.createBSON({
    profile: 'compat',
    workers: { enabled: true, size: 1, maxQueued: 4, timeoutMs: 5_000 },
  });
  const document = {
    id: new BSON.ObjectId('64b9523b35795e90949872a1'),
    long: BSON.Long.fromString('9007199254740993'),
    date: new Date('2026-07-16T00:00:00.000Z'),
  };
  const bytes = await runtime.serializeAsync(document, { forceWorker: true });
  const output = await runtime.deserializeAsync(bytes, { forceWorker: true, promoteLongs: false });
  assert.equal(output.id.toHexString(), document.id.toHexString());
  assert.equal(output.long.toString(), document.long.toString());
  assert.equal(output.date.toISOString(), document.date.toISOString());
  await runtime.close();
});

test('worker operations accept AbortSignal without attempting to clone it', async () => {
  const runtime = BSON.createBSON({
    profile: 'compat',
    workers: { enabled: true, size: 1, maxQueued: 4, timeoutMs: 5_000 },
  });
  const controller = new AbortController();
  const bytes = await runtime.serializeAsync({ ok: true }, { forceWorker: true, signal: controller.signal });
  assert.deepEqual(await runtime.deserializeAsync(bytes, { forceWorker: true, signal: controller.signal }), { ok: true });
  await runtime.close();
});
