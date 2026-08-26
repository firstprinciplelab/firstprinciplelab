'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultEditorSchema, EditorSchema } from '../../src/editor/core/Schema.js';
import { normalizeEditorDocument } from '../../src/editor/core/Document.js';
import { applyEditorOperationDetailed } from '../../src/editor/core/Operation.js';
import { EditorSecurityPolicy } from '../../src/editor/security/EditorSecurityPolicy.js';

const unsafeUrls = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  'java%73cript:alert(1)',
  'java%2573cript:alert(1)',
  'jav\u0000ascript:alert(1)',
  ' data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
  'file:///etc/passwd',
];

test('URL policy rejects encoded, mixed-case, control-character and dangerous schemes', () => {
  const policy = new EditorSecurityPolicy({
    allowedLinkProtocols: ['http:', 'https:', 'mailto:', 'tel:'],
    allowedImageProtocols: ['http:', 'https:'],
    allowRelativeUrls: true,
  });

  for (const url of unsafeUrls) assert.equal(policy.sanitizeUrl(url), '#', url);
  assert.equal(policy.sanitizeUrl('https://example.test/path'), 'https://example.test/path');
  assert.equal(policy.sanitizeUrl('/relative/path'), '/relative/path');
  assert.equal(policy.sanitizeUrl('#section'), '#section');
  assert.equal(policy.sanitizeUrl('data:image/png;base64,AAAA', { kind: 'image' }), '#');
});

test('metadata sanitation strips prototype-pollution keys at arbitrary depth', () => {
  const policy = new EditorSecurityPolicy({ limits: { maxMetaBytes: 1024 * 1024, maxMetaDepth: 20, maxMetaKeys: 100 } });
  const input = JSON.parse('{"safe":1,"nested":{"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},"name":"ok"}}');
  const output = policy.sanitizeMeta(input);

  assert.equal(output.safe, 1);
  assert.equal(output.nested.name, 'ok');
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.hasOwn(output.nested, '__proto__'), false);
  assert.equal(Object.hasOwn(output.nested, 'constructor'), false);
});

test('duplicate block ids fail closed with structured diagnostics', () => {
  const schema = createDefaultEditorSchema();
  assert.throws(() => normalizeEditorDocument({
    id: 'duplicates',
    blocks: [
      { id: 'same', type: 'paragraph', children: [{ text: 'one' }] },
      { id: 'same', type: 'paragraph', children: [{ text: 'two' }] },
    ],
  }, schema), (error) => {
    assert.equal(error.code, 'EDITOR_VALIDATION_FAILED');
    assert.ok(error.details.diagnostics.some((item) => item.code === 'EDITOR_BLOCK_ID_DUPLICATE'));
    return true;
  });
});

test('schema migrations upgrade old documents deterministically and record applied steps', () => {
  const schema = new EditorSchema({ version: 3, compile: false });
  schema.mark('bold', { normalize: (value) => value === true ? true : undefined, render: (html) => `<strong>${html}</strong>` });
  schema.block('paragraph', {
    normalize(block) { return schema.normalizeTextBlock({ ...block, type: 'paragraph' }, 'paragraph'); },
    renderHtml(block) { return `<p>${schema.renderInline(block.children)}</p>`; },
  });
  schema.migration(1, 2, (document) => ({ ...document, title: document.title || 'Migrated' }));
  schema.migration(2, 3, (document) => ({ ...document, meta: { ...(document.meta || {}), migrated: true } }));
  schema.compile();

  const document = normalizeEditorDocument({
    id: 'legacy', schemaVersion: 1, blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'old' }] }],
  }, schema);
  assert.equal(document.schemaVersion, 3);
  assert.equal(document.title, 'Migrated');
  assert.equal(document.meta.migrated, true);
  assert.deepEqual(document.__migrations, [{ from: 1, to: 2 }, { from: 2, to: 3 }]);
});

test('v2 text and mark operations preserve leaf structure and generate inverses', () => {
  const schema = createDefaultEditorSchema();
  const document = normalizeEditorDocument({
    id: 'rich', version: 0,
    blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'Hello world' }] }],
  }, schema);

  const marked = applyEditorOperationDetailed(document, {
    id: 'mark', type: 'apply_mark', baseVersion: 0, blockId: 'p', from: 0, to: 5, mark: 'bold', value: true,
  }, schema);
  assert.equal(marked.document.blocks[0].children[0].text, 'Hello');
  assert.equal(marked.document.blocks[0].children[0].bold, true);
  assert.equal(marked.document.blocks[0].children[1].text, ' world');
  assert.equal(marked.inverse.type, 'remove_mark');

  const replaced = applyEditorOperationDetailed(marked.document, {
    id: 'replace', type: 'replace_text', baseVersion: 1, blockId: 'p', from: 6, to: 11, text: 'RawNode',
  }, schema);
  assert.equal(replaced.document.blocks[0].children.map((leaf) => leaf.text).join(''), 'Hello RawNode');
  assert.equal(replaced.inverse.type, 'replace_text');
  assert.equal(replaced.inverse.text, 'world');
});

test('raw HTML requires an explicit trusted capability', () => {
  const policy = new EditorSecurityPolicy({ allowRawHtml: false });
  assert.throws(() => policy.trustHtml('<b>unsafe</b>'), (error) => error.code === 'EDITOR_RAW_HTML_DISABLED');
  const trustedPolicy = new EditorSecurityPolicy({ allowRawHtml: true });
  const trusted = trustedPolicy.trustHtml('<b>safe by application policy</b>', { source: 'test' });
  assert.equal(trustedPolicy.isTrustedHtml(trusted), true);
  assert.equal(String(trusted), '<b>safe by application policy</b>');
});
