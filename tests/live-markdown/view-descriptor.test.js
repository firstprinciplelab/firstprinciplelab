'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_MARKDOWN_TRUST,
  normalizeLiveViewDescriptor,
} from '../../src/live/src/views/LiveViewDescriptor.js';


test('legacy string views remain RNV regardless of filename-like suffixes', () => {
  const normal = normalizeLiveViewDescriptor('live.counter');
  const markdownLooking = normalizeLiveViewDescriptor('live.counter.md');
  const mkLooking = normalizeLiveViewDescriptor('live.counter.mk');

  assert.equal(normal.format, 'rnv');
  assert.equal(markdownLooking.format, 'rnv');
  assert.equal(mkLooking.format, 'rnv');
  assert.equal(normal.legacyString, true);
});


test('descriptor objects opt into Markdown and docs formats explicitly', () => {
  const markdown = normalizeLiveViewDescriptor({
    name: 'live.counter',
    format: 'markdown',
    trust: 'tenant',
    options: { toc: true, tocDepth: 9, pageModules: ['#docs-page', '#docs-page'] },
  });
  const docs = normalizeLiveViewDescriptor({ name: 'docs.live.search', format: 'docs' });

  assert.equal(markdown.format, 'markdown');
  assert.equal(markdown.trust, LIVE_MARKDOWN_TRUST.TENANT);
  assert.equal(markdown.options.tocDepth, 6);
  assert.deepEqual(markdown.options.pageModules, ['#docs-page']);
  assert.equal(docs.format, 'docs');
});


test('unknown formats and .mk-as-format fail closed', () => {
  assert.throws(
    () => normalizeLiveViewDescriptor({ name: 'live.counter', format: 'mk' }),
    (error) => error?.code === 'LIVE_VIEW_FORMAT_UNKNOWN',
  );
});
