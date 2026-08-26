'use strict';

import {
  EditorKernel,
  EditorTransaction,
  ExtensionRegistry,
} from '../_support/enterprise-source.js';

const extension = {
  name: 'acme.editor.guide',
  version: '1.0.0',
  nodes: [{ name: 'acme.notice', group: 'block', attrs: { tone: { default: 'info' } } }],
  marks: [{ name: 'acme.emphasis' }],
  commands: [{ name: 'acme.notice.insert', execute: ({ transaction, block }) => transaction.append({ type: 'block.insert', index: 0, block }) }],
  renderers: [{ name: 'acme.notice.html', render: (block) => `<aside>${String(block.text || '')}</aside>` }],
  hooks: {
    boot(kernel) {
      return kernel;
    },
  },
  async setup() {
    return () => undefined;
  },
};

const registry = new ExtensionRegistry();
registry.register(extension);
const compiled = registry.compile();
await registry.ready();

const kernel = new EditorKernel({ extensions: [extension] });
await kernel.boot();
const document = kernel.createDocument({ id: 'enterprise-extension-doc', blocks: [] });
const transaction = new EditorTransaction({
  id: 'tx-extension',
  baseVersion: 0,
  operations: [{ type: 'block.insert', index: 0, block: { id: 'notice-1', type: 'acme.notice', text: 'Extension block' } }],
});
const next = await kernel.apply(document, transaction);

process.stdout.write(`${JSON.stringify({ extensions: compiled.names, next }, null, 2)}\n`);
await kernel.shutdown();
await registry.teardown();
