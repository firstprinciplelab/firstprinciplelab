'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorTransaction, RebaseEngine } from '../_support/enterprise-source.js';

test('enterprise rebase shifts non-overlapping text edits deterministically', () => {
  const local = new EditorTransaction({
    id: 'b',
    baseVersion: 1,
    operations: [{ type: 'text.replace', blockId: 'p', from: 4, to: 4, text: 'B', transactionId: 'b' }],
  });
  const remote = {
    id: 'a',
    version: 2,
    operations: [{ type: 'text.replace', blockId: 'p', from: 0, to: 0, text: 'AA', transactionId: 'a' }],
  };
  const rebased = new RebaseEngine().rebase(local, [remote]);
  assert.equal(rebased.baseVersion, 2);
  assert.equal(rebased.operations[0].from, 6);
  assert.deepEqual(rebased.rebase.dropped, []);
  assert.equal(rebased.id, 'b');
});
