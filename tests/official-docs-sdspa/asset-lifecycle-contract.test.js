'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('core assets are classified and docs page module registers through SDSPA', async () => {
  const head = await readFile(path.join(root, 'resources/views/partials/docs/head.rnv'), 'utf8');
  const scripts = await readFile(path.join(root, 'resources/views/partials/docs/scripts.rnv'), 'utf8');
  const entry = await readFile(path.join(root, 'resources/assets/js/docs/index.js'), 'utf8');
  assert.ok((`${head}\n${scripts}`.match(/data-rn-core/g) || []).length >= 10);
  assert.match(scripts, /data-rn-page-module="docs"/);
  assert.match(entry, /__pendingSdspaInitializers/);
  assert.match(entry, /registerPageModule/);
});
