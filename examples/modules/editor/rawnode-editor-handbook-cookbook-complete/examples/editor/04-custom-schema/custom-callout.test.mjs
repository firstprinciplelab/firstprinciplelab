'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { HtmlRenderer, createDefaultEditorSchema, createEditorDocument } from 'rawnode/editor';
import { registerCallout } from './custom-callout.mjs';

test('custom callout normalizes and renders through EditorSchema', () => {
  const schema = registerCallout(createDefaultEditorSchema({ compile: false }));
  schema.compile();
  const document = createEditorDocument({
    id: 'callout-test',
    blocks: [{ type: 'acme.callout', attrs: { tone: 'invalid' }, children: [{ text: '<unsafe>' }] }],
  }, schema);
  assert.equal(document.blocks[0].attrs.tone, 'info');
  const html = new HtmlRenderer({ schema }).render(document);
  assert.match(html, /acme-callout--info/);
  assert.match(html, /&lt;unsafe&gt;/);
});
