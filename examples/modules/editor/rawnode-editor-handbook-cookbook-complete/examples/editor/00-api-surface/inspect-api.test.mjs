'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import * as Core from 'rawnode/editor';
import * as Testing from 'rawnode/editor/testing';
import * as Client from 'rawnode/editor/client';

const surfaces = {
  Core: [Core, ['EditorEngine', 'EditorSchema', 'createEditorDocument']],
  Testing: [Testing, ['MemoryEditorRepository', 'createEditorTestHarness']],
  Client: [Client, ['RawEditor', 'RawEditorState', 'OfflineOperationQueue']],
};

test('documented public package surfaces resolve', () => {
  for (const [label, [surface, names]] of Object.entries(surfaces)) {
    for (const name of names) assert.ok(name in surface, `${label}.${name} is unavailable`);
  }
});
