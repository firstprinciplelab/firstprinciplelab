'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { LivePatchPipeline } from '../../resources/assets/js/live/patches/LivePatchPipeline.js';

test('empty rejected responses are non-destructive and never enter the morph engine', async () => {
  const root = { isConnected: true };
  const record = { id: 'component:one', root, revision: 4, generation: 0, updatedAt: 0 };
  let morphCalls = 0;
  const lifecycle = [];
  const pipeline = new LivePatchPipeline({
    graph: {
      get(id) { return id === record.id ? record : null; },
      resolve(value) { return value === root ? record : null; },
    },
    morph: {
      async patch() { morphCalls++; throw new Error('morph must not run'); },
    },
    lifecycle: {
      async emit(event, payload) { lifecycle.push([event, payload]); },
    },
    diagnostics: { inc() {} },
  });

  const result = await pipeline.apply({
    componentId: record.id,
    html: '',
    status: 'rejected',
  });

  assert.equal(result.skipped, true);
  assert.equal(result.reason, 'empty-html');
  assert.equal(result.root, root);
  assert.equal(morphCalls, 0);
  assert.equal(lifecycle.some(([event]) => event === 'patch:skipped'), true);
  pipeline.close();
});
