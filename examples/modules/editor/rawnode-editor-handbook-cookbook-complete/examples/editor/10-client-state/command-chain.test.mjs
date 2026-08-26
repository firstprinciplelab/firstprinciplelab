'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorCommandChain } from 'rawnode/editor/client';

test('EditorCommandChain executes current commands in declaration order', async () => {
  const calls = [];
  const editor = {
    focus: (id) => calls.push(['focus', id]),
    insertBlock: (type, options) => calls.push(['insertBlock', type, options]),
    toggleMark: (mark, value) => calls.push(['toggleMark', mark, value]),
    flush: async () => calls.push(['flush']),
  };
  await new EditorCommandChain(editor)
    .focus('p')
    .insertBlock('paragraph', { text: 'Chained' })
    .toggleMark('bold', true)
    .save()
    .run();
  assert.deepEqual(calls.map(([name]) => name), ['focus', 'insertBlock', 'toggleMark', 'flush']);
});
