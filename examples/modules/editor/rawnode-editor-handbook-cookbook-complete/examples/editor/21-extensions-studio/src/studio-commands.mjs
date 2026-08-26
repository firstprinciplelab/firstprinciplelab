'use strict';

import {
  EditorPluginHost,
  StudioCommandRegistry,
  StudioPanelRegistry,
} from '../../_support/studio-source.js';

export function createDocumentationStudioToolkit(options = {}) {
  const editor = options.editor || null;
  const commands = new StudioCommandRegistry();
  const panels = new StudioPanelRegistry();
  const capabilities = new Set(options.capabilities || [
    'editor.commands',
    'editor.panels',
    'editor.comments',
  ]);
  const plugins = new EditorPluginHost({
    capabilities,
    policy: options.policy || (async () => true),
  });

  commands.registerMany([
    {
      id: 'docs.save',
      label: 'Save document',
      group: 'document',
      order: 10,
      keywords: ['save', 'persist'],
      execute: async () => editor?.flush?.(),
    },
    {
      id: 'docs.insertAdmonition',
      label: 'Insert admonition',
      group: 'insert',
      order: 20,
      keywords: ['note', 'warning', 'callout'],
      execute: (_context, tone = 'note') => editor?.insertBlock?.('docs.admonition', {
        attrs: { tone, title: tone[0].toUpperCase() + tone.slice(1) },
      }),
    },
  ]);

  panels.register({
    id: 'docs.inspector',
    slot: 'inspector',
    side: 'right',
    order: 20,
    mount(slot, context = {}) {
      const heading = document.createElement('h2');
      heading.textContent = 'Documentation inspector';
      const status = document.createElement('p');
      status.textContent = context.document?.title || 'No document selected';
      slot.replaceChildren(heading, status);
      return () => slot.replaceChildren();
    },
  });

  return Object.freeze({
    commands,
    panels,
    plugins,
    capabilities,
  });
}

export default createDocumentationStudioToolkit;
