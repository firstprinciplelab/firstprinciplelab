'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
const read = (file) => readFile(path.join(root, file), 'utf8');

test('one canonical Vuexy documentation shell owns both selectors', async () => {
  const layout = await read('resources/views/layouts/live/docs.rnv');
  const wrapper = await read('resources/views/layouts/docs.rnv');
  assert.match(layout, /id="rn-docs-layout"/);
  assert.match(layout, /id="app"/);
  assert.match(layout, /data-rn-sdspa-shell/);
  assert.match(layout, /data-rn-sdspa-target/);
  assert.equal(wrapper.trim(), "@include('layouts.live.docs')");
});

test('layout references licensed Vuexy assets without redistributing relative demo paths', async () => {
  const head = await read('resources/views/partials/docs/head.rnv');
  const scripts = await read('resources/views/partials/docs/scripts.rnv');
  assert.match(head, /asset\('vendor\/css\/core\.css'\)/);
  assert.match(scripts, /asset\('vendor\/js\/menu\.js'\)/);
  assert.doesNotMatch(`${head}\n${scripts}`, /\.\.\/\.\.\/assets/);
  assert.match(`${head}\n${scripts}`, /data-rn-core/);
});
