'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { VIEW_DOCS_PAGES } from '../../config/docs/menus/view/catalog.js';
import { buildViewDocumentationContext } from '../../app/Support/Docs/ViewDocumentationContext.js';

test('RawNode View official documentation catalogue is complete and published', async () => {
  assert.equal(VIEW_DOCS_PAGES.length, 150);
  assert.equal(new Set(VIEW_DOCS_PAGES.map((page) => page.id)).size, 150);
  assert.ok(VIEW_DOCS_PAGES.every((page) => page.contentStatus === 'published'));
});

test('every RawNode View documentation source is substantive', async () => {
  for (const page of VIEW_DOCS_PAGES) {
    const source = await readFile(path.resolve(page.source), 'utf8');
    assert.match(source, /^---\n/);
    assert.match(source, new RegExp(`pageId: ${page.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.ok(source.includes(`# ${page.title}`));
    assert.ok(source.replace(/^---[\s\S]*?---/m, '').trim().split(/\s+/).length >= 500);
  }
});

test('documentation context exposes SDSPA shell and navigation data', () => {
  const page = VIEW_DOCS_PAGES[94];
  const context = buildViewDocumentationContext(page, { req: { url: `/docs/1.x/view/${page.path}` } });
  assert.equal(context.page.id, page.id);
  assert.equal(context.docsSection.key, 'view');
  assert.equal(context.sdspaEnabled, true);
  assert.ok(Array.isArray(context.docsNavTree));
  assert.equal(context.meta.pageModules, '/assets/js/docs/view/index.js');
});

test('route source uses the canonical Router.docsSpa integration', async () => {
  const source = await readFile(path.resolve('routes/view-docs.js'), 'utf8');
  assert.match(source, /Router\.docsSpa\(/);
  assert.match(source, /layoutTarget:\s*'#rn-docs-layout'/);
  assert.match(source, /target:\s*'#app'/);
});
