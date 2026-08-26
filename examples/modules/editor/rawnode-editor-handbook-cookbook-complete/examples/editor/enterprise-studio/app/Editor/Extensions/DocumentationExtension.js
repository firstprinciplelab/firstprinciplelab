'use strict';

export const DocumentationExtension = Object.freeze({
  name: 'documentation',
  version: '1.0.0',
  dependencies: ['rawnode.core'],
  capabilities: ['documentation-admonitions'],
  nodes: [{
    name: 'docs.admonition',
    group: 'block',
    text: true,
    attrs: {
      kind: { default: 'note' },
      title: { default: 'Note' },
    },
  }],
  commands: [{
    name: 'docs.insertAdmonition',
    label: 'Insert admonition',
    execute({ editor }, kind = 'note') {
      return editor?.insertBlock?.({
        id: crypto.randomUUID(),
        type: 'docs.admonition',
        attrs: { kind, title: kind[0].toUpperCase() + kind.slice(1) },
        text: '',
      });
    },
  }],
});

export default DocumentationExtension;
