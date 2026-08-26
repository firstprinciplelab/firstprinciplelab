'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawMongoEditorRepository } from 'rawnode/editor';

const requiredMethods = ['find', 'create', 'save', 'compareAndSwap', 'delete', 'list', 'withTransaction', 'health'];

test('RawMongo document adapter retains the EditorRepository contract', () => {
  const repository = new RawMongoEditorRepository({ supportsTransactions: true });
  for (const method of requiredMethods) assert.equal(typeof repository[method], 'function', method);
});
