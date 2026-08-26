'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import docsConfig from '../../config/docs.js';
import { DocsCatalog } from '../../app/Services/Docs/DocsCatalog.js';
import { DocsSearchIndex } from '../../app/Services/Docs/DocsSearchIndex.js';

const search = new DocsSearchIndex(new DocsCatalog(docsConfig), docsConfig.search);

test('search is bounded, ranked, and returns canonical links', () => {
  const results = search.search('live components lifecycle', { limit: 5 });
  assert.ok(results.length > 0);
  assert.equal(results[0].href.startsWith('/docs/1.x/'), true);
  assert.ok(results.some((entry) => entry.id === 'live-components'));
  assert.ok(results.length <= 5);
});

test('search rejects oversized queries and escapes rendered results', () => {
  assert.throws(() => search.search('x'.repeat(300)), (error) => error.code === 'DOCS_SEARCH_QUERY_TOO_LARGE');
  const html = search.renderResults([{ title: '<img>', description: '<script>', href: '/docs/1.x/live' }]);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
