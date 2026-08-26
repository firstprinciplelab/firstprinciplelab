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
