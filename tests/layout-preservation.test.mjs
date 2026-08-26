'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const layout = await readFile(path.join(root, 'resources/views/layouts/docs.rnv'), 'utf8');

test('docs layout keeps the original TOC and CSS class contracts', () => {
  assert.match(layout, /<details class="docs-mobile-toc d-xl-none mb-5">/);
  assert.match(layout, /<aside class="docs-toc-column d-none d-xl-block" data-docs-toc aria-label="On this page">/);
  assert.match(layout, /class="docs-content-shell" data-docs-content-shell/);
  assert.match(layout, /class="docs-article-content markdown-body js-doc-content"/);
});

test('docs layout declares exactly one canonical SDSPA startup owner', () => {
  assert.match(layout, /data-rn-sdspa-target="#app"/);
  assert.match(layout, /data-rn-sdspa-layout-target="#rn-docs-layout"/);
  assert.match(layout, /id="rn-docs-layout"[\s\S]*?data-rn-sdspa-shell/);
  assert.match(layout, /id="app"[\s\S]*?data-rn-sdspa-target/);
  assert.match(layout, /"autoStart": false/);
  assert.doesNotMatch(layout, /<script[^>]+src="[^"]*rawnode-sdspa\.js/);
});

test('docs module is a real safe module URL rather than the bare docs token', () => {
  assert.match(layout, /data-rn-page-modules="\{\{asset\('js\/rawnode-docs\.js'\)\}\}\?v=/);
  assert.doesNotMatch(layout, /data-rn-page-modules="docs(?:,|")/);
});
