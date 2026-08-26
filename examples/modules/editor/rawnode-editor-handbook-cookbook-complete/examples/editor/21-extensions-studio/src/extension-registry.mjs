'use strict';

import {
  ExtensionRegistry,
  coreEditorExtension,
} from '../../_support/enterprise-source.js';

export const documentationExtension = Object.freeze({
  name: 'docs.authoring',
  version: '1.0.0',
  priority: 50,
  dependencies: ['rawnode.core'],
  capabilities: ['docs.admonitions', 'docs.terms'],
  nodes: [
    {
      name: 'docs.admonition',
      group: 'container',
      children: true,
      attrs: {
        tone: { default: 'note' },
        title: { default: 'Note' },
      },
    },
  ],
  marks: [
    {
      name: 'docs.term',
      attrs: {
        definitionId: { required: true },
      },
    },
  ],
  commands: [
    {
      name: 'docs.insertAdmonition',
      execute({ editor }, options = {}) {
        const tone = String(options.tone || 'note');
        return editor?.insertBlock?.({
          id: options.id || `admonition-${Date.now()}`,
          type: 'docs.admonition',
          attrs: {
            tone,
            title: options.title || tone[0].toUpperCase() + tone.slice(1),
          },
          children: options.children || [],
        });
      },
    },
  ],
  hooks: {
    async beforeDocumentSave(document) {
      return {
        ...document,
        meta: {
          ...(document.meta || {}),
          documentationExtension: '1.0.0',
        },
      };
    },
  },
});

export async function compileDocumentationExtensions(context = {}) {
  const registry = new ExtensionRegistry();
  registry
    .register(coreEditorExtension)
    .register(documentationExtension);

  const snapshot = registry.compile(context);
  await registry.ready();

  return Object.freeze({ registry, snapshot });
}

export default compileDocumentationExtensions;
