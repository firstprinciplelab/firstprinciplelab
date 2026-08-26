# HTML, Text, Markdown, and JSON Rendering

**Source-verified** · **Test-verified** · **Executed in this response**

## Purpose

Render one structured document to every public output format with security boundaries visible.

## Level

Beginner. This directory covers Example 6 from the progressive ladder.

## Runtime

Node.js ESM.

## Prerequisites

Public renderers and compiled default schema.

## Exact file structure

```text
.env.example
render-all.mjs
render-all.test.mjs
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/03-renderers/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_ALLOW_RAW_HTML=false
EDITOR_DATA_IMAGES=false
```

**File**: `examples/editor/03-renderers/render-all.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  HtmlRenderer,
  JsonRenderer,
  MarkdownRenderer,
  PlainTextRenderer,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

const schema = createDefaultEditorSchema({ compile: true });
const document = createEditorDocument({
  id: 'render-demo',
  title: 'Renderer safety',
  blocks: [
    { id: 'h', type: 'heading', attrs: { level: 2 }, children: [{ text: 'Safe rendering' }] },
    { id: 'p', type: 'paragraph', children: [
      { text: '<script>alert(1)</script>' },
      { text: ' safe link', link: true, href: 'javascript:alert(1)' },
    ] },
    { id: 'u', type: 'acme.unknown', payload: { preserved: true } },
  ],
}, schema);

const html = new HtmlRenderer({ schema }).render(document);
const text = new PlainTextRenderer({ schema }).render(document);
const markdown = new MarkdownRenderer({ schema }).render(document);
const json = new JsonRenderer({ schema }).render(document);

process.stdout.write(`${JSON.stringify({ html, text, markdown, json }, null, 2)}\n`);
```

**File**: `examples/editor/03-renderers/render-all.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HtmlRenderer,
  JsonRenderer,
  MarkdownRenderer,
  PlainTextRenderer,
  createDefaultEditorSchema,
  createEditorDocument,
} from 'rawnode/editor';

test('all renderers produce portable output and HTML stays safe', () => {
  const schema = createDefaultEditorSchema({ compile: true });
  const document = createEditorDocument({
    id: 'render-test',
    blocks: [{ id: 'p', type: 'paragraph', children: [{ text: '<script>x</script>' }] }],
  }, schema);
  const html = new HtmlRenderer({ schema }).render(document);
  assert.doesNotMatch(html, /<script>/i);
  assert.match(html, /&lt;script&gt;/);
  assert.equal(new PlainTextRenderer({ schema }).render(document), '<script>x</script>');
  assert.match(new MarkdownRenderer({ schema }).render(document), /script/);
  assert.equal(JSON.parse(new JsonRenderer({ schema }).render(document)).id, 'render-test');
});
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/03-renderers/render-all.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

Each renderer walks the normalized document; HTML escapes text and applies URL policy while JSON preserves the structured source.

## Failure behavior

Unsafe protocols are removed or rejected according to the renderer/security policy.

## Cleanup

No long-lived resources.

## Production notes

Render published content on the server; do not ship the authoring runtime to readers.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
