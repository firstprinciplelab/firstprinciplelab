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
