# Document Creation and Normalization

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Create deterministic documents and normalize legacy, incomplete, malformed, and unknown-block input.

## Level

Beginner. This directory covers Example 2–3 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

Public Core and testing exports.

## Exact file structure

```text
.env.example
create-document.mjs
create-document.test.mjs
normalize-existing.mjs
normalize-existing.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/01-document-basics/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=compat
EDITOR_ALLOW_RAW_HTML=false
```

**File**: `examples/editor/01-document-basics/create-document.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';
import {
  DeterministicEditorIdGenerator,
  FakeClock,
} from 'rawnode/editor/testing';

const ids = new DeterministicEditorIdGenerator({ seed: 'document-basics' });
const clock = new FakeClock('2026-07-31T00:00:00.000Z');
const schema = createDefaultEditorSchema({ compile: true, idGenerator: ids });

const document = createEditorDocument({
  id: 'article-welcome',
  title: 'Welcome to RawNode Editor',
  status: 'draft',
  meta: {
    slug: 'welcome-to-rawnode-editor',
    description: 'A normalized structured document.',
  },
  blocks: [
    { id: 'heading-intro', type: 'heading', attrs: { level: 1 }, children: [{ text: 'RawNode Editor' }] },
    { id: 'paragraph-intro', type: 'paragraph', children: [{ text: 'Primitive Node.js, structured content, and safe rendering.' }] },
    { id: 'quote-philosophy', type: 'quote', children: [{ text: 'The document model is authoritative; HTML is an output.' }] },
    { id: 'code-example', type: 'code', attrs: { language: 'js' }, code: "console.log('RawNode');" },
    { id: 'image-logo', type: 'image', src: 'https://rawnode.dev/assets/logo.png', alt: 'RawNode logo' },
  ],
}, schema, { clock: { now: () => clock.date() }, idGenerator: ids });

process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
```

**File**: `examples/editor/01-document-basics/create-document.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultEditorSchema, createEditorDocument } from 'rawnode/editor';
import { DeterministicEditorIdGenerator, FakeClock } from 'rawnode/editor/testing';

test('document creation establishes identity, versions, and timestamps', () => {
  const ids = new DeterministicEditorIdGenerator({ seed: 'create' });
  const clock = new FakeClock('2026-07-31T00:00:00.000Z');
  const schema = createDefaultEditorSchema({ compile: true, idGenerator: ids });
  const document = createEditorDocument({
    id: 'doc-1',
    title: 'Created document',
    blocks: [{ type: 'paragraph', children: [{ text: 'Hello' }] }],
  }, schema, { clock: { now: () => clock.date() }, idGenerator: ids });
  assert.equal(document.id, 'doc-1');
  assert.equal(document.version, 0);
  assert.equal(document.schemaVersion, schema.version);
  assert.equal(document.createdAt, '2026-07-31T00:00:00.000Z');
  assert.match(document.blocks[0].id, /^blk_create_/);
});
```

**File**: `examples/editor/01-document-basics/normalize-existing.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  createDefaultEditorSchema,
  normalizeEditorDocument,
} from 'rawnode/editor';
import { DeterministicEditorIdGenerator, FakeClock } from 'rawnode/editor/testing';

const ids = new DeterministicEditorIdGenerator({ seed: 'normalize' });
const clock = new FakeClock('2026-07-31T01:00:00.000Z');
const schema = createDefaultEditorSchema({
  compile: true,
  idGenerator: ids,
  unknownBlockPolicy: 'preserve',
});

const legacy = {
  _id: 'legacy-document',
  title: 'Legacy input',
  version: '2',
  tenant_id: 'tenant-a',
  workspace_id: 'docs',
  meta: {
    slug: 'legacy-input',
    __proto__: { polluted: true },
  },
  blocks: [
    { type: 'paragraph', children: [{ text: 42 }] },
    { type: 'acme.future-widget', version: 7, payload: { answer: 42 } },
  ],
};

const normalized = normalizeEditorDocument(legacy, schema, {
  clock,
  idGenerator: ids,
});

process.stdout.write(`${JSON.stringify(normalized, null, 2)}\n`);
```

**File**: `examples/editor/01-document-basics/normalize-existing.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultEditorSchema, normalizeEditorDocument } from 'rawnode/editor';
import { DeterministicEditorIdGenerator } from 'rawnode/editor/testing';

test('normalization preserves unknown blocks and supplies missing identities', () => {
  const schema = createDefaultEditorSchema({
    compile: true,
    idGenerator: new DeterministicEditorIdGenerator({ seed: 'normalize-test' }),
    unknownBlockPolicy: 'preserve',
  });
  const document = normalizeEditorDocument({
    _id: 'legacy',
    blocks: [
      { type: 'paragraph', children: [{ text: 'Known' }] },
      { type: 'acme.unknown', payload: { safe: true } },
    ],
  }, schema);
  assert.equal(document.id, 'legacy');
  assert.equal(document.blocks[1].type, 'acme.unknown');
  assert.equal(document.blocks[1].__unknown, true);
  assert.equal(Object.hasOwn(document.meta, '__proto__'), false);
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/01-document-basics/create-document.test.mjs
node --test examples/editor/01-document-basics/normalize-existing.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

The schema normalizes blocks, assigns stable identities, applies timestamps, preserves unknown blocks under policy, and emits an immutable document shape.

## Failure behavior

Validation rejects irrecoverable document shapes; repairable fields are normalized.

## Cleanup

No long-lived resources.

## Production notes

Use nondeterministic IDs and the application clock outside tests.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
