'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ClientSchema } from 'rawnode/editor/client';

test('ClientSchema rejects duplicate registrations and compiles its own immutable registration boundary', () => {
  const schema = new ClientSchema();
  schema.registerBlock('acme.callout', { create() {}, update() {} });
  schema.registerMark('highlight', { tag: 'mark' });
  assert.throws(() => schema.registerBlock('acme.callout', { create() {}, update() {} }));
  const compiled = schema.compile();
  assert.equal(compiled, schema);
  assert.equal(compiled.blocks.has('acme.callout'), true);
  assert.equal(compiled.marks.has('highlight'), true);
  assert.equal(compiled.snapshot().compiled, true);
  assert.throws(() => compiled.registerMark('later', {}), /compiled/i);
});
