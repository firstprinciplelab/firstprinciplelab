'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyClientOperationDetailed, setTitleOperation } from 'rawnode/editor/client';

test('client operation helpers create versioned optimistic mutations with inverses', () => {
  const document = { id: 'd', version: 0, title: 'Before', meta: {}, blocks: [] };
  const operation = setTitleOperation(document, 'After');
  const result = applyClientOperationDetailed(document, operation);
  assert.equal(result.document.title, 'After');
  assert.equal(result.document.version, 1);
  assert.equal(result.inverse.type, 'set_title');
  assert.equal(result.inverse.title, 'Before');
});
