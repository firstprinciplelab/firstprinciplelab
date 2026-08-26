'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import docsConfig from '../../config/docs.js';
import { DocsCatalog } from '../../app/Services/Docs/DocsCatalog.js';

const catalog = new DocsCatalog(docsConfig);

test('catalog resolves canonical documentation routes', () => {
  assert.equal(catalog.resolvePath('/docs/1.x/live/components').id, 'live-components');
  assert.equal(catalog.resolvePath('/docs/1.x/live/interactive-example').view, 'docs.live.interactive-example');
  assert.equal(catalog.list().length, 25);
});

test('catalog produces ordered sections and stable neighbors', () => {
  const pages = catalog.list();
  assert.equal(pages[0].id, 'docs-home');
  assert.equal(pages.at(-1).id, 'security');
  const live = catalog.resolveId('live');
  assert.equal(live.next.id, 'live-components');
  assert.ok(catalog.sections().some((section) => section.id === 'live'));
});

test('catalog rejects traversal and unknown routes', () => {
  assert.throws(() => catalog.resolvePath('/docs/1.x/../secrets'), /Invalid|escapes/);
  assert.throws(() => catalog.resolvePath('/docs/1.x/unknown'), (error) => error.code === 'DOCS_PAGE_NOT_FOUND');
});
