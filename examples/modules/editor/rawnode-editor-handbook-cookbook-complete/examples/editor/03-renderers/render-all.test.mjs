'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HtmlRenderer,
  JsonRenderer,
  MarkdownRenderer,
  PlainTextRenderer,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

test('all renderers produce portable output and HTML stays safe', () => {
  const schema = createDefaultEditorSchema({ compile: true });
  const document = createEditorDocument({
    id: 'render-test',
    blocks: [{ id: 'p', type: 'paragraph', children: [{ text: '<script>x</script>' }] }],
  }, schema);
  const html = new HtmlRenderer({ schema }).render(document);
  assert.doesNotMatch(html, /<script>/i);
  assert.match(html, /&lt;script&gt;/);
  assert.equal(new PlainTextRenderer({ schema }).render(document), '<script>x</script>');
  assert.match(new MarkdownRenderer({ schema }).render(document), /script/);
  assert.equal(JSON.parse(new JsonRenderer({ schema }).render(document)).id, 'render-test');
});
