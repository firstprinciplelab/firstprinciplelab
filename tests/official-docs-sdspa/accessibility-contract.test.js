'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('shell provides skip navigation, live announcement, target focus, and semantic landmarks', async () => {
  const layout = await readFile(path.join(root, 'resources/views/layouts/live/docs.rnv'), 'utf8');
  assert.match(layout, /class="rn-skip-link"/);
  assert.match(layout, /aria-live="polite"/);
  assert.match(layout, /<main[\s\S]*id="app"/);
  assert.match(layout, /tabindex="-1"/);
  assert.match(layout, /<article/);
});

test('page module handles reduced-motion hash focus and keyboard search', async () => {
  const accessibility = await readFile(path.join(root, 'resources/assets/js/docs/accessibility.js'), 'utf8');
  const search = await readFile(path.join(root, 'resources/assets/js/docs/search.js'), 'utf8');
  assert.match(accessibility, /prefers-reduced-motion/);
  assert.match(accessibility, /heading\.focus/);
  assert.match(search, /event\.metaKey \|\| event\.ctrlKey/);
  assert.match(search, /event\.key === 'Escape'/);
});
