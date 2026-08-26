# Examples 32–33 — Enterprise Extensions and Editor Studio

**Source-verified** · **Test-verified** · **Zero external dependencies**

## Purpose

Compile a dependency-ordered server extension, then register Studio commands, panels, and capability-gated plugins without sharing ownership of the RawEditor canvas.

## Runtime

Node.js for extension/registry contracts; browser for mounted Studio panels.

## Prerequisites

The bundled Editor Enterprise and Studio source snapshot. No npm packages or build step.

## Exact file structure

```text
.env.example
src/extension-registry.mjs
src/studio-commands.mjs
tests/extension-registry.test.mjs
tests/studio-commands.test.mjs
```

## Run

From the cookbook package root:

```bash
node tools/validate-examples.mjs
```

The release gate executes the tests referenced by `EXAMPLES.json` with the bundled source snapshot and validation loader. Browser rendering, live network behavior, RawMongo durability, and Redis fanout remain deployment validations rather than simulated success claims.

## Complete code

**File**: `examples/editor/21-extensions-studio/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_STUDIO_ENABLED=true
EDITOR_COMMENTS_ENABLED=true
EDITOR_WORKFLOW_ENABLED=true
```

**File**: `examples/editor/21-extensions-studio/src/extension-registry.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/21-extensions-studio/src/studio-commands.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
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
```

**File**: `examples/editor/21-extensions-studio/tests/extension-registry.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileDocumentationExtensions,
  documentationExtension,
} from '../src/extension-registry.mjs';

test('Enterprise extension registry compiles dependency-ordered immutable contributions', async () => {
  const { registry, snapshot } = await compileDocumentationExtensions();

  assert.equal(snapshot.extensions.has('rawnode.core'), true);
  assert.equal(snapshot.extensions.has(documentationExtension.name), true);
  assert.equal(snapshot.nodes.get('docs.admonition').extension, 'docs.authoring');
  assert.equal(snapshot.marks.get('docs.term').extension, 'docs.authoring');
  assert.equal(snapshot.commands.has('docs.insertAdmonition'), true);
  assert.deepEqual(snapshot.capabilities.get('docs.admonitions'), ['docs.authoring']);

  const transformed = await snapshot.invokeHook('beforeDocumentSave', {
    id: 'guide',
    meta: {},
  });
  assert.equal(transformed.meta.documentationExtension, '1.0.0');
  assert.throws(() => registry.register({ name: 'late' }), /compiled and immutable/i);

  await registry.teardown();
});
```

**File**: `examples/editor/21-extensions-studio/tests/studio-commands.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDocumentationStudioToolkit } from '../src/studio-commands.mjs';

test('Studio commands, panels, and plugins remain outside the editor-owned canvas', async () => {
  const calls = [];
  const editor = {
    async flush() { calls.push(['flush']); return { ok: true }; },
    insertBlock(type, options) { calls.push(['insertBlock', type, options]); return true; },
  };
  const toolkit = createDocumentationStudioToolkit({ editor });

  assert.deepEqual(
    toolkit.commands.list().map((command) => command.id),
    ['docs.save', 'docs.insertAdmonition'],
  );
  await toolkit.commands.execute('docs.save');
  await toolkit.commands.execute('docs.insertAdmonition', {}, 'warning');
  assert.deepEqual(calls.map(([name]) => name), ['flush', 'insertBlock']);
  assert.equal(toolkit.panels.list('right')[0].id, 'docs.inspector');

  let mounted = 0;
  let cleaned = 0;
  await toolkit.plugins.install({
    name: 'docs.review-tools',
    requires: ['editor.commands'],
    mount() { mounted += 1; return () => { cleaned += 1; }; },
  });
  assert.equal(mounted, 1);
  await toolkit.plugins.destroy();
  assert.equal(cleaned, 1);
});
```

## Validation boundary

The extension and command/plugin contracts are executed in Node. Panel DOM rendering, focus order, keyboard navigation, and screen-reader behavior require a real browser.
