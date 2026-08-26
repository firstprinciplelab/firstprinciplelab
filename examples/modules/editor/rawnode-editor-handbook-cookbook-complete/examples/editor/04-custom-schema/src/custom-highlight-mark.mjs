'use strict';

import {
  HtmlRenderer,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

export function registerHighlight(schema) {
  schema.mark('highlight', {
    normalize(value) {
      return value === false || value == null ? null : String(value || 'yellow');
    },
    renderHtml(text, value) {
      const tone = ['yellow', 'green', 'blue'].includes(value) ? value : 'yellow';
      return `<mark data-tone="${tone}">${text}</mark>`;
    },
  });
  return schema;
}

const schema = registerHighlight(createDefaultEditorSchema({ compile: false }));
schema.compile();
const document = createEditorDocument({
  id: 'mark-demo',
  blocks: [{
    id: 'p',
    type: 'paragraph',
    children: [
      { text: 'Normal ' },
      { text: 'highlighted', highlight: 'green' },
    ],
  }],
}, schema);

process.stdout.write(`${new HtmlRenderer({ schema }).render(document)}\n`);
