'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultEditorSchema, createEditorDocument } from 'rawnode/editor';
import { DeterministicEditorIdGenerator, FakeClock } from 'rawnode/editor/testing';

test('document creation establishes identity, versions, and timestamps', () => {
  const ids = new DeterministicEditorIdGenerator({ seed: 'create' });
  const clock = new FakeClock('2026-07-31T00:00:00.000Z');
  const schema = createDefaultEditorSchema({ compile: true, idGenerator: ids });
  const document = createEditorDocument({
    id: 'doc-1',
    title: 'Created document',
    blocks: [{ type: 'paragraph', children: [{ text: 'Hello' }] }],
  }, schema, { clock: { now: () => clock.date() }, idGenerator: ids });
  assert.equal(document.id, 'doc-1');
  assert.equal(document.version, 0);
  assert.equal(document.schemaVersion, schema.version);
  assert.equal(document.createdAt, '2026-07-31T00:00:00.000Z');
  assert.match(document.blocks[0].id, /^blk_create_/);
});
