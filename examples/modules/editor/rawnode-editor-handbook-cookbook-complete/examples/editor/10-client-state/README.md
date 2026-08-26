# Client State, Operation Helpers, Command Chain, and ClientSchema

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Demonstrate optimistic state, public browser operations, fluent command execution, and matching client renderers.

## Level

Intermediate. This directory covers Example 20–23 from the progressive ladder.

## Runtime

Node.js DOM-independent tests plus browser integration.

## Prerequisites

rawnode/editor/client.

## Exact file structure

```text
.env.example
client-operations.mjs
client-operations.test.mjs
client-schema.js
client-schema.test.mjs
command-chain.test.mjs
state-reconciliation.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/10-client-state/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_AUTOSAVE_MS=1500
EDITOR_MAX_PENDING=256
EDITOR_OFFLINE_QUEUE=true
EDITOR_OFFLINE_QUEUE_ITEMS=1000
EDITOR_OFFLINE_QUEUE_BYTES=2097152
```

**File**: `examples/editor/10-client-state/client-operations.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  applyClientOperationDetailed,
  applyMarkOperation,
  batchOperation,
  deleteTextOperation,
  insertBlockOperation,
  insertTextOperation,
  moveBlockOperation,
  removeBlockOperation,
  removeMarkOperation,
  replaceDocumentOperation,
  replaceTextOperation,
  setMetaOperation,
  setTitleOperation,
  splitBlockOperation,
  updateBlockOperation,
} from 'rawnode/editor/client';

let document = {
  id: 'client-ops', version: 0, title: 'Client', meta: {},
  blocks: [
    { id: 'a', type: 'paragraph', children: [{ text: 'Alpha' }] },
    { id: 'b', type: 'paragraph', children: [{ text: 'Beta' }] },
  ],
};
const operations = [
  updateBlockOperation(document, 'a', { children: [{ text: 'Updated' }] }),
  insertBlockOperation({ ...document, version: 1 }, 1, { id: 'c', type: 'paragraph', children: [{ text: 'C' }] }),
  moveBlockOperation({ ...document, version: 2 }, 'b', 0),
  setMetaOperation({ ...document, version: 3 }, { local: true }),
  setTitleOperation({ ...document, version: 4 }, 'Client operations'),
  insertTextOperation({ ...document, version: 5 }, 'a', 1, 'x'),
  deleteTextOperation({ ...document, version: 6 }, 'a', 0, 1),
  replaceTextOperation({ ...document, version: 7 }, 'a', 0, 1, 'Z'),
  splitBlockOperation({ ...document, version: 8 }, 'a', 2, { id: 'a-split' }),
  applyMarkOperation({ ...document, version: 9 }, 'a', 0, 2, 'bold', true),
  removeMarkOperation({ ...document, version: 10 }, 'a', 0, 2, 'bold'),
  removeBlockOperation({ ...document, version: 11 }, 'b'),
  batchOperation({ ...document, version: 12 }, [setTitleOperation(document, 'Nested')]),
  replaceDocumentOperation({ ...document, version: 13 }, { title: 'Replacement', blocks: [{ id: 'r', type: 'paragraph', children: [{ text: 'R' }] }] }),
];
const output = [];
for (const input of operations) {
  const operation = { ...input, baseVersion: document.version };
  const result = applyClientOperationDetailed(document, operation);
  document = result.document;
  output.push({ type: operation.type, version: document.version, inverse: result.inverse });
}
process.stdout.write(`${JSON.stringify({ output, document }, null, 2)}\n`);
```

**File**: `examples/editor/10-client-state/client-operations.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyClientOperationDetailed, setTitleOperation } from 'rawnode/editor/client';

test('client operation helpers create versioned optimistic mutations with inverses', () => {
  const document = { id: 'd', version: 0, title: 'Before', meta: {}, blocks: [] };
  const operation = setTitleOperation(document, 'After');
  const result = applyClientOperationDetailed(document, operation);
  assert.equal(result.document.title, 'After');
  assert.equal(result.document.version, 1);
  assert.equal(result.inverse.type, 'set_title');
  assert.equal(result.inverse.title, 'Before');
});
```

**File**: `examples/editor/10-client-state/client-schema.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { ClientSchema } from '#editor-client';

export function createApplicationClientSchema() {
  const schema = new ClientSchema({ unknownBlock: 'preserve' });
  schema.registerBlock('acme.callout', {
    create(block) {
      const element = document.createElement('aside');
      element.className = `acme-callout acme-callout--${block.attrs?.tone || 'info'}`;
      element.dataset.blockId = block.id;
      element.textContent = block.children?.map((leaf) => leaf.text).join('') || '';
      return element;
    },
    update(element, block) {
      element.className = `acme-callout acme-callout--${block.attrs?.tone || 'info'}`;
      element.textContent = block.children?.map((leaf) => leaf.text).join('') || '';
      return element;
    },
  });
  schema.registerMark('highlight', {
    tag: 'mark',
    attributes: (value) => ({ 'data-tone': value || 'yellow' }),
  });
  return schema.compile();
}
```

**File**: `examples/editor/10-client-state/client-schema.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { ClientSchema } from 'rawnode/editor/client';

test('ClientSchema rejects duplicate registrations and compiles its own immutable registration boundary', () => {
  const schema = new ClientSchema();
  schema.registerBlock('acme.callout', { create() {}, update() {} });
  schema.registerMark('highlight', { tag: 'mark' });
  assert.throws(() => schema.registerBlock('acme.callout', { create() {}, update() {} }));
  const compiled = schema.compile();
  assert.equal(compiled, schema);
  assert.equal(compiled.blocks.has('acme.callout'), true);
  assert.equal(compiled.marks.has('highlight'), true);
  assert.equal(compiled.snapshot().compiled, true);
  assert.throws(() => compiled.registerMark('later', {}), /compiled/i);
});
```

**File**: `examples/editor/10-client-state/command-chain.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorCommandChain } from 'rawnode/editor/client';

test('EditorCommandChain executes current commands in declaration order', async () => {
  const calls = [];
  const editor = {
    focus: (id) => calls.push(['focus', id]),
    insertBlock: (type, options) => calls.push(['insertBlock', type, options]),
    toggleMark: (mark, value) => calls.push(['toggleMark', mark, value]),
    flush: async () => calls.push(['flush']),
  };
  await new EditorCommandChain(editor)
    .focus('p')
    .insertBlock('paragraph', { text: 'Chained' })
    .toggleMark('bold', true)
    .save()
    .run();
  assert.deepEqual(calls.map(([name]) => name), ['focus', 'insertBlock', 'toggleMark', 'flush']);
});
```

**File**: `examples/editor/10-client-state/state-reconciliation.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawEditorState, setTitleOperation, updateBlockOperation } from 'rawnode/editor/client';

const base = {
  id: 'state-doc',
  type: 'document',
  schemaVersion: 1,
  version: 0,
  title: 'Base',
  status: 'draft',
  tenantId: null,
  workspaceId: null,
  meta: {},
  blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'Before' }] }],
  createdAt: '2026-07-31T00:00:00.000Z',
  updatedAt: '2026-07-31T00:00:00.000Z',
};

test('RawEditorState reconciles optimistic, acknowledged, retryable-rejected, discarded, and remote operations', () => {
  const state = new RawEditorState(base);
  let emissions = 0;
  const unsubscribe = state.subscribe(() => { emissions += 1; });

  const title = { ...setTitleOperation(state.get(), 'Optimistic title'), id: 'state-title' };
  state.enqueue(title);
  assert.equal(state.get().title, 'Optimistic title');
  state.markSending(title.id);
  state.acknowledge(title.id, { document: { ...base, title: 'Optimistic title', version: 1 }, version: 1 });
  assert.equal(state.serverVersion(), 1);

  const update = { ...updateBlockOperation(state.get(), 'p', { children: [{ text: 'Pending' }] }), id: 'state-update' };
  state.enqueue(update);
  const rejected = state.reject(update.id, Object.assign(new Error('Rejected'), { code: 'EDITOR_FORBIDDEN' }));
  assert.equal(rejected.status, 'queued');
  assert.equal(state.pendingOperations().length, 1);
  assert.equal(state.snapshot().status.error.code, 'EDITOR_FORBIDDEN');
  state.discard(update.id);
  assert.equal(state.pendingOperations().length, 0);

  state.applyRemote({ id: 'remote-title', type: 'set_title', baseVersion: 1, title: 'Remote' }, 2);
  assert.equal(state.get().title, 'Remote');
  assert.equal(state.hasSeen('remote-title'), true);
  assert.ok(emissions >= 5);
  unsubscribe();
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/10-client-state/client-operations.test.mjs
node --test examples/editor/10-client-state/client-schema.test.mjs
node --test examples/editor/10-client-state/command-chain.test.mjs
node --test examples/editor/10-client-state/state-reconciliation.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

RawEditorState recomputes from committed state plus pending operations; acknowledgements advance the base; schema compilation locks renderer definitions.

## Failure behavior

Rejected operations remain inspectable until explicitly discarded; duplicate IDs are ignored/rejected by contract.

## Cleanup

Unsubscribe state listeners and dispose browser components.

## Production notes

Keep optimistic state bounded and let the server version remain authoritative.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
