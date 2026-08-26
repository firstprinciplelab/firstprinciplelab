'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonBuffer } from '../utils/JsonParse.js';
import { stringifyJson } from '../utils/JsonStringify.js';
import { closeJsonParsePools } from '../utils/JsonParsePool.js';
import { closeJsonStringifyPools } from '../utils/JsonStringifyPool.js';

test('worker parsing never detaches sibling frame slices', async () => {
  const firstText = JSON.stringify({ value: 'x'.repeat(4096) });
  const secondText = JSON.stringify({ sibling: true });
  const parent = Buffer.from(`${firstText}${secondText}`);
  const first = parent.subarray(0, Buffer.byteLength(firstText));
  const second = parent.subarray(Buffer.byteLength(firstText));
  const parsed = await parseJsonBuffer(first, { worker: { enabled: true, asyncThresholdBytes: 1, poolSize: 1, maxPending: 8, maxPendingBytes: 1024 * 1024, timeoutMs: 5000 } });
  assert.equal(parsed.value.length, 4096);
  assert.equal(JSON.parse(second.toString()).sibling, true);
  assert.ok(parent.byteLength > 0);
});

test('worker stringify returns a valid owned buffer', async () => {
  const output = await stringifyJson({ hello: 'world', list: Array.from({ length: 100 }, (_, index) => index) }, { worker: { enabled: true, asyncThresholdBytes: 1, poolSize: 1, maxPending: 8, maxPendingBytes: 1024 * 1024, timeoutMs: 5000 } });
  assert.equal(JSON.parse(output.toString()).hello, 'world');
});

test.after(async () => { await closeJsonParsePools(); await closeJsonStringifyPools(); });
