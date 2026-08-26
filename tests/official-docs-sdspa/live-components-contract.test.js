'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('every docs Live component uses an explicit stable key and explicit actions', async () => {
  const directory = path.join(root, 'app/Http/Live/Docs');
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.js')) continue;
    const source = await readFile(path.join(directory, name), 'utf8');
    assert.match(source, /static key = 'docs-/);
    assert.match(source, /static explicitActions = true/);
  }
});

test('full-page Markdown Live component delegates the shell to LivePageRenderer', async () => {
  const source = await readFile(path.join(root, 'app/Http/Live/Docs/InteractiveDocsPage.js'), 'utf8');
  assert.match(source, /format: 'markdown'/);
  assert.match(source, /layout: 'layouts\.live\.docs'/);
  assert.doesNotMatch(source, /format: 'docs'/);
});

test('installed Live components import and expose their configured keys', async (t) => {
  const packageFile = path.join(root, 'package.json');
  try { await readFile(packageFile, 'utf8'); } catch { t.skip('Live import aliases are available after installation.'); return; }
  const module = await import(new URL('../../app/Http/Live/Docs/InteractiveCounter.js', import.meta.url));
  assert.equal(module.default.key, 'docs-interactive-counter');
  assert.equal(module.default.explicitActions, true);
});
