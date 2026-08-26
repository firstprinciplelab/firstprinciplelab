# Examples 34–35 — RawNode Reactive, View, and Import Maps

**Source-verified** · **Test-verified** · **Zero external dependencies**

## Purpose

Use RawNode Reactive for shell state and RawNode View for the initial `.rnv` document while keeping RawEditor as the exclusive owner of editable DOM, selection, and composition.

## Runtime

RawNode View plus a modern browser.

## Prerequisites

The canonical `#reactivity`, `#domx`, and Editor browser aliases provided by the application import map.

## Exact file structure

```text
.env.example
config/importmap.js
resources/assets/js/editor-shell.js
resources/views/editor/studio.rnv
resources/views/layouts/editor.rnv
tests/reactive-shell-contract.test.mjs
tests/view-importmap-contract.test.mjs
```

## Run

From the cookbook package root:

```bash
node tools/validate-examples.mjs
```

The release gate executes the tests referenced by `EXAMPLES.json` with the bundled source snapshot and validation loader. Browser rendering, live network behavior, RawMongo durability, and Redis fanout remain deployment validations rather than simulated success claims.

## Complete code

**File**: `examples/editor/22-reactive-view/.env.example`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```dotenv
EDITOR_STUDIO_ENABLED=true
EDITOR_REALTIME_ENABLED=true
RAWNODE_VIEW_HYDRATE=false
```

**File**: `examples/editor/22-reactive-view/config/importmap.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

export const imports = Object.freeze({
  '#editor/client': '/assets/js/editor/index.js',
  '#editor-shell': '/assets/js/editor-shell.js',
  '#reactivity': '/assets/js/reactive/libs/reactivity.js',
  '#domx': '/assets/js/reactive/libs/domx.js',
});

export default Object.freeze({ imports });
```

**File**: `examples/editor/22-reactive-view/resources/assets/js/editor-shell.js`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import {
  batch,
  computed,
  effect,
  onCleanup,
  signal,
} from '#reactivity';
import domx from '#domx';

/**
 * Reactive owns only the Studio shell. RawEditor remains the sole owner of the
 * editable canvas, selection, composition state, and keyed DOM projection.
 */
export function mountEditorShell({ root, editor = null } = {}) {
  if (!root) throw new TypeError('mountEditorShell requires a root element.');
  const editorElement = editor || root.querySelector('raw-editor');
  if (!editorElement) throw new Error('RawEditor element was not found.');

  const connection = signal('connecting');
  const pending = signal(0);
  const title = signal('Untitled');
  const message = computed(() => {
    if (connection() === 'offline') return `Offline — ${pending()} pending`;
    if (pending() > 0) return `Saving ${pending()} change(s)…`;
    return connection() === 'connected' ? 'Saved' : 'Ready';
  });

  const statusNode = root.querySelector('[data-editor-status]');
  const titleNode = root.querySelector('[data-editor-title]');
  const disposers = [];

  const listen = (name, handler) => {
    editorElement.addEventListener(name, handler);
    disposers.push(() => editorElement.removeEventListener(name, handler));
  };

  listen('raw-editor:loaded', (event) => batch(() => {
    title(event.detail?.document?.title || 'Untitled');
    pending(Number(event.detail?.restoredOperations || 0));
    connection('connected');
  }));
  listen('raw-editor:change', (event) => {
    pending(Number(event.detail?.pending || editorElement.getPendingOperations?.().length || 1));
  });
  listen('raw-editor:saved', (event) => batch(() => {
    pending(Number(event.detail?.pending || 0));
    connection('connected');
  }));
  listen('raw-editor:realtime-status', (event) => {
    const state = event.detail?.status || event.detail?.state || event.detail;
    connection(state === 'disconnected' ? 'offline' : String(state || 'connected'));
  });

  const stop = effect(() => {
    if (statusNode) domx(statusNode).text(message());
    if (titleNode) domx(titleNode).text(title());
  });
  disposers.push(stop);

  const destroy = () => {
    for (const dispose of disposers.splice(0).reverse()) dispose?.();
  };
  onCleanup(destroy);

  return Object.freeze({
    connection,
    pending,
    title,
    message,
    destroy,
  });
}

export default mountEditorShell;
```

**File**: `examples/editor/22-reactive-view/resources/views/editor/studio.rnv`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```html
@extends('layouts.editor')

@section('title')Edit {{ document.title }}@endsection

@section('content')
<section id="editor-shell" aria-labelledby="editor-shell-title">
  <header>
    <p>RawNode Editor Studio</p>
    <h1 id="editor-shell-title" data-editor-title>{{ document.title }}</h1>
    <p data-editor-status role="status" aria-live="polite">Connecting…</p>
  </header>

  <aside aria-label="Document outline" data-studio-panel="outline"></aside>

  <section aria-label="Editable document">
    <raw-editor
      document-id="{{ document.id }}"
      endpoint="/api/editor/{{ document.id }}"
      actor-id="{{ actorId }}"
      realtime
      realtime-url="{{ realtimeUrl }}"
    ></raw-editor>
  </section>

  <aside aria-label="Document inspector" data-studio-panel="inspector"></aside>
</section>
@endsection

@push('scripts')
<script type="module">
  import '#editor/client';
  import { mountEditorShell } from '#editor-shell';

  const root = document.querySelector('#editor-shell');
  const runtime = mountEditorShell({ root });
  window.addEventListener('pagehide', () => runtime.destroy(), { once: true });
</script>
@endpush
```

**File**: `examples/editor/22-reactive-view/resources/views/layouts/editor.rnv`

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
  <title>@yield('title', 'RawNode Editor Studio')</title>
  @importmapPreload(['#editor/client', '#editor-shell', '#reactivity', '#domx'])
  @importmap
  @stack('head')
</head>
<body>
  <a href="#editor-main">Skip to editor</a>
  <main id="editor-main">
    @yield('content')
  </main>
  @stack('scripts')
</body>
</html>
```

**File**: `examples/editor/22-reactive-view/tests/reactive-shell-contract.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mountEditorShell } from '../resources/assets/js/editor-shell.js';

class TextNode {
  constructor() { this.textContent = ''; }
}

class FakeEditor extends EventTarget {
  getPendingOperations() { return []; }
}

test('Reactive shell observes RawEditor events without owning the editable subtree', () => {
  const status = new TextNode();
  const title = new TextNode();
  const editor = new FakeEditor();
  const root = {
    querySelector(selector) {
      if (selector === 'raw-editor') return editor;
      if (selector === '[data-editor-status]') return status;
      if (selector === '[data-editor-title]') return title;
      return null;
    },
  };

  const runtime = mountEditorShell({ root, editor });
  editor.dispatchEvent(new CustomEvent('raw-editor:loaded', {
    detail: { document: { title: 'Reactive Guide' }, restoredOperations: 0 },
  }));
  assert.equal(runtime.title(), 'Reactive Guide');
  assert.equal(runtime.connection(), 'connected');

  editor.dispatchEvent(new CustomEvent('raw-editor:change', { detail: { pending: 2 } }));
  assert.equal(runtime.pending(), 2);
  assert.equal(runtime.message(), 'Saving 2 change(s)…');

  runtime.destroy();
});
```

**File**: `examples/editor/22-reactive-view/tests/view-importmap-contract.test.mjs`

**Anchor**: This file does not currently exist.

**Action**: Create the file.

**Payload**:

```js
'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('View template and import map preserve explicit browser ownership boundaries', async () => {
  const [layout, page, importMap, shell] = await Promise.all([
    readFile(path.join(root, 'resources/views/layouts/editor.rnv'), 'utf8'),
    readFile(path.join(root, 'resources/views/editor/studio.rnv'), 'utf8'),
    readFile(path.join(root, 'config/importmap.js'), 'utf8'),
    readFile(path.join(root, 'resources/assets/js/editor-shell.js'), 'utf8'),
  ]);

  assert.match(layout, /@importmap/);
  assert.match(page, /<raw-editor/);
  assert.match(page, /import \{ mountEditorShell \} from '#editor-shell'/);
  assert.match(importMap, /'#editor\/client'/);
  assert.match(importMap, /'#reactivity'/);
  assert.match(importMap, /'#domx'/);
  assert.doesNotMatch(shell, /shadowRoot|contenteditable|innerHTML/);
});
```

## Validation boundary

Signals, event contracts, cleanup, template structure, and import-map aliases are contract-tested. Actual caret, IME, clipboard, accessibility, and mobile behavior require real-browser testing.
