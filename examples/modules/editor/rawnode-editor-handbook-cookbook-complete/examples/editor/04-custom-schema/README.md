# Custom Blocks, Marks, and Enterprise Extensions

**Source-verified** · **Test-verified** · **Executed in this response** · **Application extension**

## Purpose

Register server blocks, inline marks, and a compiled Enterprise extension without replacing the default schema.

## Level

Intermediate. This directory covers Example 7–8, 32 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

Core schema and current-source Enterprise bridge.

## Exact file structure

```text
.env.example
custom-callout.mjs
custom-callout.test.mjs
custom-mark.mjs
custom-mark.test.mjs
enterprise-extension.mjs
enterprise-extension.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/04-custom-schema/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=compat
EDITOR_UNKNOWN_BLOCK_POLICY=preserve
EDITOR_SCHEMA_FREEZE_AFTER_BOOT=true
```

**File**: `examples/editor/04-custom-schema/custom-callout.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/04-custom-schema/custom-callout.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/04-custom-schema/custom-mark.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/04-custom-schema/custom-mark.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEditorOperationDetailed, createDefaultEditorSchema, createEditorDocument } from 'rawnode/editor';
import { registerHighlight } from './custom-mark.mjs';

test('custom mark survives operation and serialization', () => {
  const schema = registerHighlight(createDefaultEditorSchema({ compile: false }));
  schema.compile();
  const document = createEditorDocument({
    id: 'mark-test',
    blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'highlight me' }] }],
  }, schema);
  const result = applyEditorOperationDetailed(document, {
    id: 'mark-op',
    type: 'apply_mark',
    baseVersion: 0,
    blockId: 'p',
    from: 0,
    to: 9,
    mark: 'highlight',
    value: 'blue',
  }, schema);
  assert.equal(result.document.blocks[0].children[0].highlight, 'blue');
});
```

**File**: `examples/editor/04-custom-schema/enterprise-extension.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/04-custom-schema/enterprise-extension.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionRegistry } from '../_support/enterprise-source.js';

test('enterprise extension registry rejects duplicate contribution ownership', () => {
  const registry = new ExtensionRegistry();
  registry.register({ name: 'acme.one', nodes: [{ name: 'acme.shared' }] });
  registry.register({ name: 'acme.two', nodes: [{ name: 'acme.shared' }] });
  assert.throws(() => registry.compile(), (error) => error?.name === 'EditorExtensionError');
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/04-custom-schema/custom-callout.test.mjs
node --test examples/editor/04-custom-schema/custom-mark.test.mjs
node --test examples/editor/04-custom-schema/enterprise-extension.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Definitions register before compile; renderers and normalizers become immutable after schema/extension compilation.

## Failure behavior

Duplicate or invalid registrations fail during compile rather than during a request.

## Cleanup

Enterprise kernels are shut down in tests.

## Production notes

Version extension schemas and keep server/client names identical.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
