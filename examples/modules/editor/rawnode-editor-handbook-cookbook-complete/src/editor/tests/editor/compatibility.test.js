'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultEditorSchema } from '../../src/editor/core/Schema.js';
import { createEditorDocument, normalizeEditorDocument } from '../../src/editor/core/Document.js';
import { applyEditorOperation } from '../../src/editor/core/Operation.js';
import { HtmlRenderer } from '../../src/editor/renderers/HtmlRenderer.js';

function fixture() {
  return {
    id: 'compat-doc',
    version: 0,
    title: 'Compatibility',
    blocks: [
      { id: 'p1', type: 'paragraph', children: [{ text: 'Hello', bold: true }, { text: ' world' }] },
      { id: 'h1', type: 'heading', level: 2, children: [{ text: 'Heading' }] },
    ],
    meta: { slug: 'compatibility' },
  };
}

test('legacy document shape and five default blocks normalize without losing data', () => {
  const schema = createDefaultEditorSchema();
  const document = normalizeEditorDocument({
    ...fixture(),
    blocks: [
      ...fixture().blocks,
      { id: 'q1', type: 'quote', children: [{ text: 'Quote' }] },
      { id: 'c1', type: 'code', code: 'const ok = true;', attrs: { lang: 'js' } },
      { id: 'i1', type: 'image', src: 'https://example.test/a.png', alt: 'A', caption: [{ text: 'Caption' }] },
    ],
  }, schema);

  assert.equal(document.id, 'compat-doc');
  assert.equal(document.version, 0);
  assert.deepEqual(document.blocks.map((block) => block.type), ['paragraph', 'heading', 'quote', 'code', 'image']);
  assert.equal(document.blocks[0].children[0].bold, true);
  assert.equal(document.meta.slug, 'compatibility');
});

test('all six v1 operations retain their public behavior', () => {
  const schema = createDefaultEditorSchema();
  let document = createEditorDocument(fixture(), schema);

  document = applyEditorOperation(document, {
    id: 'op-insert', type: 'insert_block', baseVersion: 0, index: 1,
    block: { id: 'p2', type: 'paragraph', children: [{ text: 'Inserted' }] },
  }, schema);
  assert.equal(document.version, 1);
  assert.equal(document.blocks[1].id, 'p2');

  document = applyEditorOperation(document, {
    id: 'op-update', type: 'update_block', baseVersion: 1, blockId: 'p2',
    patch: { children: [{ text: 'Updated', italic: true }] },
  }, schema);
  assert.equal(document.blocks[1].children[0].text, 'Updated');
  assert.equal(document.blocks[1].children[0].italic, true);

  document = applyEditorOperation(document, {
    id: 'op-move', type: 'move_block', baseVersion: 2, blockId: 'p2', toIndex: 0,
  }, schema);
  assert.equal(document.blocks[0].id, 'p2');

  document = applyEditorOperation(document, {
    id: 'op-meta', type: 'set_meta', baseVersion: 3, meta: { category: 'docs' },
  }, schema);
  assert.equal(document.meta.category, 'docs');

  document = applyEditorOperation(document, {
    id: 'op-remove', type: 'remove_block', baseVersion: 4, blockId: 'p2',
  }, schema);
  assert.equal(document.blocks.some((block) => block.id === 'p2'), false);

  document = applyEditorOperation(document, {
    id: 'op-replace', type: 'replace_document', baseVersion: 5,
    document: { id: 'ignored', title: 'Replaced', blocks: [{ id: 'r1', type: 'paragraph', children: [{ text: 'Replacement' }] }] },
  }, schema);
  assert.equal(document.id, 'compat-doc');
  assert.equal(document.title, 'Replaced');
  assert.equal(document.blocks[0].id, 'r1');
  assert.equal(document.version, 6);
});

test('HTML renderer preserves the current article contract and escapes unsafe content', () => {
  const schema = createDefaultEditorSchema();
  const renderer = new HtmlRenderer({ schema });
  const html = renderer.render({
    id: 'render-doc',
    version: 7,
    blocks: [{ id: 'x', type: 'paragraph', children: [{ text: '<unsafe>', bold: true }] }],
  });

  assert.match(html, /<article class="rn-editor-document"/);
  assert.match(html, /data-rn-document="render-doc"/);
  assert.match(html, /data-rn-version="7"/);
  assert.match(html, /<strong>&lt;unsafe&gt;<\/strong>/);
  assert.doesNotMatch(html, /<unsafe>/);
});

test('unknown blocks are preserved opaquely instead of becoming paragraphs', () => {
  const schema = createDefaultEditorSchema();
  const raw = {
    id: 'custom-1',
    type: 'acme.chart',
    series: [{ name: 'Revenue', values: [1, 2, 3] }],
    options: { stacked: true },
  };
  const document = normalizeEditorDocument({ id: 'unknown-doc', blocks: [raw] }, schema);
  const block = document.blocks[0];

  assert.equal(block.type, 'acme.chart');
  assert.equal(block.__unknown, true);
  assert.equal(JSON.stringify(block.series), JSON.stringify(raw.series));
  assert.equal(JSON.stringify(block.options), JSON.stringify(raw.options));
  const html = schema.renderBlock(block);
  assert.match(html, /Unsupported (?:editor )?block/);
  assert.match(html, /acme\.chart/);
});
