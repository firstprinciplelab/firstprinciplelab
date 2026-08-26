'use strict';

import {
  HtmlRenderer,
  MarkdownRenderer,
  PlainTextRenderer,
  createDefaultEditorSchema,
  createEditorDocument,
  escapeHtml,
} from 'rawnode/editor';

export function registerCallout(schema) {
  schema.block('acme.callout', {
    normalize(block) {
      const tone = ['info', 'warning', 'success'].includes(block?.attrs?.tone) ? block.attrs.tone : 'info';
      return {
        ...block,
        type: 'acme.callout',
        attrs: { ...(block.attrs || {}), tone },
        children: schema.normalizeChildren(block.children),
      };
    },
    validate(block) {
      return Array.isArray(block.children);
    },
    renderHtml(block) {
      const tone = escapeHtml(block.attrs?.tone || 'info');
      return `<aside class="acme-callout acme-callout--${tone}">${schema.renderInline(block.children)}</aside>`;
    },
    renderMarkdown(block) {
      return `> [!${String(block.attrs?.tone || 'info').toUpperCase()}]\n> ${schema.plainText(block)}`;
    },
    plainText(block) {
      return schema.normalizeChildren(block.children).map((leaf) => leaf.text).join('');
    },
  });
  return schema;
}

const schema = registerCallout(createDefaultEditorSchema({ compile: false }));
schema.compile();
const document = createEditorDocument({
  id: 'callout-demo',
  blocks: [{ id: 'callout-1', type: 'acme.callout', attrs: { tone: 'warning' }, children: [{ text: 'Deploy migrations before traffic.' }] }],
}, schema);

process.stdout.write(`${JSON.stringify({
  document,
  html: new HtmlRenderer({ schema }).render(document),
  markdown: new MarkdownRenderer({ schema }).render(document),
  text: new PlainTextRenderer({ schema }).render(document),
}, null, 2)}\n`);
