'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultEditorSchema, normalizeEditorDocument } from 'rawnode/editor';
import { DeterministicEditorIdGenerator } from 'rawnode/editor/testing';

test('normalization preserves unknown blocks and supplies missing identities', () => {
  const schema = createDefaultEditorSchema({
    compile: true,
    idGenerator: new DeterministicEditorIdGenerator({ seed: 'normalize-test' }),
    unknownBlockPolicy: 'preserve',
  });
  const document = normalizeEditorDocument({
    _id: 'legacy',
    blocks: [
      { type: 'paragraph', children: [{ text: 'Known' }] },
      { type: 'acme.unknown', payload: { safe: true } },
    ],
  }, schema);
  assert.equal(document.id, 'legacy');
  assert.equal(document.blocks[1].type, 'acme.unknown');
  assert.equal(document.blocks[1].__unknown, true);
  assert.equal(Object.hasOwn(document.meta, '__proto__'), false);
});
