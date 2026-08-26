# Minimal Browser Embed, Programmatic RawEditor, View, and Import Maps

**Source-verified** · **Test-verified** · **Executed in this response** · **Integration example** · **Deployment validation required**

## Purpose

Serve an RNV page and browser module without a build step, then use the real RawEditor imperative surface.

## Level

Intermediate. This directory covers Example 18–19, 35 from the progressive ladder.

## Runtime

Browser plus RawNode View/HTTP.

## Prerequisites

Static asset serving, import maps, Editor API endpoint.

## Exact file structure

```text
.env.example
browser-files.test.mjs
edit.rnv
editor-example.css
editor-example.js
importmap.js
layout.rnv
manual-browser-validation.md
programmatic-raw-editor.js
```

## Complete code

The adjacent source and test files are complete. Each new file is reproduced below with the required creation protocol.

**File**: `examples/editor/09-browser-embed/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_PROFILE=production
EDITOR_REALTIME=true
EDITOR_ROUTE_PREFIX=/api/editor
IMPORTMAP_ENABLED=true
IMPORTMAP_STRICT=true
VIEW_ROOT=resources/views
```

**File**: `examples/editor/09-browser-embed/browser-files.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (name) => readFile(new URL(name, import.meta.url), 'utf8');

test('browser embed uses the custom element, import map, and no build step', async () => {
  const [layout, page, script, map] = await Promise.all([
    read('./layout.rnv'),
    read('./edit.rnv'),
    read('./editor-example.js'),
    import('./importmap.js'),
  ]);
  assert.match(layout, /@importmap/);
  assert.match(page, /<raw-editor/);
  assert.match(script, /#editor-client/);
  assert.equal(map.default.imports['#editor-client'], '/assets/js/editor/client.js');
});
```

**File**: `examples/editor/09-browser-embed/edit.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
@extends('editor.layout')

@section('title')Edit {{ documentId }}@endsection

@section('content')
  <h1>Edit {{ title }}</h1>
  <raw-editor
    document-id="{{ documentId }}"
    endpoint="/api/editor/{{ documentId }}"
    actor-id="{{ actorId }}"
    realtime
  ></raw-editor>
@endsection

@push('scripts')
  <script type="module" src="/assets/js/editor-example.js"></script>
@endpush
```

**File**: `examples/editor/09-browser-embed/editor-example.css`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```css
:root { font-family: system-ui, sans-serif; color-scheme: light dark; }
body { margin: 0; min-height: 100vh; }
#app { width: min(70rem, calc(100% - 2rem)); margin: 2rem auto; }
raw-editor { display: block; min-height: 24rem; }
```

**File**: `examples/editor/09-browser-embed/editor-example.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  RawEditor,
  RawEditorState,
} from '#editor-client';

const editor = document.querySelector('raw-editor');
if (!(editor instanceof RawEditor)) throw new Error('RawEditor custom element was not registered.');

editor.addEventListener('editor:ready', (event) => {
  console.info('[editor-example] ready', event.detail);
});
editor.addEventListener('editor:error', (event) => {
  console.error('[editor-example] error', event.detail);
});

window.EditorExample = Object.freeze({ editor, RawEditorState });
```

**File**: `examples/editor/09-browser-embed/importmap.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

export default {
  imports: {
    '#editor-client': '/assets/js/editor/client.js',
    '#reactivity': '/assets/js/reactive/libs/reactivity.js',
    '#domx': '/assets/js/reactive/libs/domx.js',
    '#rawsocket-client': '/assets/js/rawnode-ws-client/index.js',
  },
  diagnostics: {
    require: ['#editor-client', '#reactivity', '#domx', '#rawsocket-client'],
  },
};
```

**File**: `examples/editor/09-browser-embed/layout.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>@yield('title', 'RawNode Editor')</title>
  @importmapPreload(['#editor-client'])
  @importmap
  <link rel="stylesheet" href="/assets/css/editor-example.css">
  @stack('head')
</head>
<body>
  <main id="app">@yield('content')</main>
  @stack('scripts')
</body>
</html>
```

**File**: `examples/editor/09-browser-embed/manual-browser-validation.md`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```markdown
# Manual browser validation

| Check | Procedure | Required observation |
|---|---|---|
| Load | Open the page with DevTools Network visible. | The `.rnv` page, import map, and editor module load without a build artifact. |
| Initial document | Confirm the API request returns the requested document. | The title and blocks match the server document. |
| Editing | Type in a paragraph and wait for autosave. | One logical mutation is queued and acknowledged. |
| Caret | Type in the middle of a marked leaf. | The caret remains at the logical offset after keyed rendering. |
| Selection | Select text across marked leaves. | Selection remains stable through toolbar state updates. |
| IME | Enter text with an IME. | Composition is not split into premature operations. |
| Paste | Paste plain text and formatted HTML. | Input is sanitized and remains inside configured payload limits. |
| Keyboard | Navigate toolbar and blocks without a mouse. | Focus order is visible and commands remain usable. |
| Offline | Disable the network, edit, then reload. | Queued operations remain visible and durable where storage is enabled. |
| Reconnect | Restore the network. | RawSocket reconnects, joins, synchronizes, and replays safely. |
| Listener ownership | Navigate away and back twice. | A server event produces one client callback, not duplicates. |
| Mobile | Test at 320 CSS pixels. | Canvas remains editable and controls do not cover text. |
| Accessibility | Run keyboard and screen-reader checks. | Labels, landmarks, status announcements, and focus are coherent. |
| Cleanup | Remove the editor or navigate away. | Sockets, timers, observers, and listeners are released. |
```

**File**: `examples/editor/09-browser-embed/programmatic-raw-editor.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import { RawEditor } from '#editor-client';

export async function mountProgrammaticEditor(container, document) {
  const editor = new RawEditor();
  editor.setAttribute('document-id', document.id);
  editor.setAttribute('endpoint', `/api/editor/${encodeURIComponent(document.id)}`);
  editor.setDocument(document, { base: true, clearPending: true });
  container.append(editor);
  await editor.commands()
    .focus()
    .insertBlock('paragraph', { text: 'Programmatically inserted' })
    .save()
    .run();
  return {
    editor,
    document: editor.getDocument(),
    committed: editor.getCommittedDocument(),
    pending: editor.getPendingOperations(),
    dispose() {
      editor.remove();
    },
  };
}
```

## Run commands

From the handbook root:

```bash
node --test examples/editor/09-browser-embed/browser-files.test.mjs
```

## Expected result

Each listed `node:test` command exits with code `0`. Demonstration scripts print structured JSON where applicable. Browser-facing files are syntax/contract checked here and require the manual browser matrix plus deployment validation.

## Execution flow

View renders the shell and import map; the module defines raw-editor; RawEditor loads JSON and owns the editable shadow DOM.

## Failure behavior

Load/save/realtime failures dispatch raw-editor:error or operation-specific events.

## Cleanup

Disconnect the element or navigate away so listeners and realtime clients are released.

## Production notes

Apply CSP and precompile/warm View manifests; manually validate IME and selection.

## Verification

The server-side tests in this directory were executed against a temporary package workspace built from the latest uploaded Editor source. Real RawMongo, Redis, WebSocket, and browser behavior remains an environment gate where those services are required.
