'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveRequestBundler } from '../../resources/assets/js/live/batching/LiveRequestBundler.js';

test('latest-only batching settles superseded actions and sends the newest operation', async () => {
  const sent = [];
  const bundler = new LiveRequestBundler({ supportsBatch: () => true, sendBatch: async (payload) => { sent.push(payload); return { operations: payload.operations.map((item) => ({ operationId: item.operationId, status: 'acknowledged' })) }; } });
  const first = bundler.enqueue({ operationId: 'one', componentId: 'counter', action: 'search', params: ['a'] }, { mode: 'latest-only' });
  const second = bundler.enqueue({ operationId: 'two', componentId: 'counter', action: 'search', params: ['ab'] }, { mode: 'latest-only' });
  assert.deepEqual(await first, { status: 'superseded', operationId: 'one', supersededBy: 'two' });
  await bundler.flush();
  assert.equal((await second).status, 'acknowledged');
  assert.equal(sent[0].operations.length, 1);
  assert.equal(sent[0].operations[0].operationId, 'two');
  bundler.close();
});
