'use strict';

import {
  HtmlRenderer,
  JsonRenderer,
  MarkdownRenderer,
  PlainTextRenderer,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

const schema = createDefaultEditorSchema({ compile: true });
const document = createEditorDocument({
  id: 'render-demo',
  title: 'Renderer safety',
  blocks: [
    { id: 'h', type: 'heading', attrs: { level: 2 }, children: [{ text: 'Safe rendering' }] },
    { id: 'p', type: 'paragraph', children: [
      { text: '<script>alert(1)</script>' },
      { text: ' safe link', link: true, href: 'javascript:alert(1)' },
    ] },
    { id: 'u', type: 'acme.unknown', payload: { preserved: true } },
  ],
}, schema);

const html = new HtmlRenderer({ schema }).render(document);
const text = new PlainTextRenderer({ schema }).render(document);
const markdown = new MarkdownRenderer({ schema }).render(document);
const json = new JsonRenderer({ schema }).render(document);

process.stdout.write(`${JSON.stringify({ html, text, markdown, json }, null, 2)}\n`);
