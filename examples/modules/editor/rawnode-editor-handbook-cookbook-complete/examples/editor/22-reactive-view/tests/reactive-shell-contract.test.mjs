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
