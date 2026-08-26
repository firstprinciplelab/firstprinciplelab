'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('docs page module has one abortable mount/unmount lifecycle', async () => {
  const source = await readFile(path.join(root, 'resources/assets/js/docs/page-module.js'), 'utf8');
  assert.match(source, /new AbortController\(\)/);
  assert.match(source, /async mount/);
  assert.match(source, /async unmount/);
  assert.match(source, /raw:updated/);
  assert.match(source, /cleanups\.splice\(0\)\.reverse\(\)/);
});

test('Vuexy shell initializes once and page widgets clean up idempotently', async () => {
  const source = await readFile(path.join(root, 'resources/assets/js/docs/vuexy-adapter.js'), 'utf8');
  assert.match(source, /if \(this\.shellBooted\) return this/);
  assert.match(source, /pageMounts\.has/);
  assert.match(source, /Tooltip\(element\)/);
  assert.match(source, /dispose\?\.\(\)/);
  assert.match(source, /PerfectScrollbar/);
});
