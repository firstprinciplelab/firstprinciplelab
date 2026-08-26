'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileDocumentationExtensions,
  documentationExtension,
} from '../src/extension-registry.mjs';

test('Enterprise extension registry compiles dependency-ordered immutable contributions', async () => {
  const { registry, snapshot } = await compileDocumentationExtensions();

  assert.equal(snapshot.extensions.has('rawnode.core'), true);
  assert.equal(snapshot.extensions.has(documentationExtension.name), true);
  assert.equal(snapshot.nodes.get('docs.admonition').extension, 'docs.authoring');
  assert.equal(snapshot.marks.get('docs.term').extension, 'docs.authoring');
  assert.equal(snapshot.commands.has('docs.insertAdmonition'), true);
  assert.deepEqual(snapshot.capabilities.get('docs.admonitions'), ['docs.authoring']);

  const transformed = await snapshot.invokeHook('beforeDocumentSave', {
    id: 'guide',
    meta: {},
  });
  assert.equal(transformed.meta.documentationExtension, '1.0.0');
  assert.throws(() => registry.register({ name: 'late' }), /compiled and immutable/i);

  await registry.teardown();
});
