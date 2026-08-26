'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createEditorTestHarness } from 'rawnode/editor/testing';
import Article from '../app/Models/Article.js';
import ArticleCalloutBlock from '../app/Editor/Blocks/ArticleCalloutBlock.js';

test('article application creates, edits, revisions, conflicts, publishes, and renders callouts', async () => {
  const harness = createEditorTestHarness({
    seed: 'article-app',
    config: { revisions: { enabled: true, snapshotEvery: 1 } },
    extendSchema(schema) { schema.block(ArticleCalloutBlock.type, ArticleCalloutBlock); },
  });
  try {
    const article = await Article.create(harness.engine, {
      id: 'article-1',
      title: 'RawNode Editor',
      slug: 'rawnode-editor',
      blocks: [{
        id: 'callout-1',
        type: 'article.callout',
        data: { tone: 'success', title: 'Fast by design', text: 'Primitive Node.js, zero dependencies.' },
      }],
    }, harness.context());

    const updated = await article.apply(harness.operation('set_title', {
      id: 'article-title',
      baseVersion: 0,
      title: 'RawNode Editor in Production',
    }), harness.context());
    assert.equal(updated.document.version, 1);

    await assert.rejects(
      article.apply(harness.operation('set_title', { id: 'stale', baseVersion: 0, title: 'Stale' }), harness.context()),
      (error) => error?.code === 'EDITOR_VERSION_CONFLICT',
    );

    const revisions = await article.revisions();
    assert.equal(revisions.length, 1);
    const published = await article.publish(harness.context());
    assert.equal(published.status, 'published');
    assert.equal(published.version, 2);
    const html = await article.renderHtml();
    assert.match(html, /article-callout--success/);
    assert.match(html, /Primitive Node\.js/);
  } finally {
    await harness.close();
  }
});
