'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  inferSdspaViewFormat,
  normalizeSdspaViewFormat,
  resolveSdspaViewFormat,
} from '../../src/sdspa/core/SdspaViewFormat.js';
import { SdspaPageDescriptor } from '../../src/sdspa/contracts/SdspaPageDescriptor.js';

test('canonical format names and aliases normalize deterministically', () => {
  assert.equal(normalizeSdspaViewFormat('rnv'), 'rnv');
  assert.equal(normalizeSdspaViewFormat('md'), 'markdown');
  assert.equal(normalizeSdspaViewFormat('.md'), 'markdown');
  assert.equal(normalizeSdspaViewFormat('documentation'), 'docs');
  assert.equal(normalizeSdspaViewFormat('auto'), 'auto');
});

test('direct view-name extensions infer the source renderer', () => {
  assert.deepEqual(inferSdspaViewFormat('pages.account.md'), {
    format: 'markdown',
    extension: '.md',
    canonicalView: 'pages.account.md',
  });

  assert.deepEqual(inferSdspaViewFormat('pages/account.markdown'), {
    format: 'markdown',
    extension: '.markdown',
    canonicalView: 'pages/account.md',
  });

  assert.equal(resolveSdspaViewFormat({}, 'pages.account').format, 'rnv');
  assert.equal(resolveSdspaViewFormat({}, 'pages.account.md').format, 'markdown');

  const suffixed = inferSdspaViewFormat('pages.account.markdown?preview=1#source');
  assert.deepEqual(suffixed, {
    format: 'markdown',
    extension: '.markdown',
    canonicalView: 'pages.account.md',
  });
});

test('format, type and extension declarations compile into one contract', () => {
  assert.equal(
    resolveSdspaViewFormat({ format: 'markdown' }, 'pages.account').format,
    'markdown',
  );

  const typeAlias = resolveSdspaViewFormat({ type: 'markdown' }, 'pages.account');
  assert.equal(typeAlias.format, 'markdown');
  assert.equal(typeAlias.source, 'type');
  assert.equal(typeAlias.compatibilityAlias, true);

  const extensionAlias = resolveSdspaViewFormat({ extension: '.md' }, 'pages.account');
  assert.equal(extensionAlias.format, 'markdown');
  assert.equal(extensionAlias.source, 'extension');
});

test('conflicting format declarations fail closed', () => {
  assert.throws(
    () => resolveSdspaViewFormat(
      { format: 'markdown', viewFormat: 'docs' },
      'pages.account',
    ),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_CONFLICT',
  );

  assert.throws(
    () => resolveSdspaViewFormat(
      { format: 'rnv' },
      'pages.account.md',
    ),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_EXTENSION_MISMATCH',
  );
});

test('unrelated type values are not reinterpreted as view formats', () => {
  const result = resolveSdspaViewFormat({ type: 'page' }, 'pages.account');
  assert.equal(result.format, 'rnv');
  assert.equal(result.source, 'default');
});


test('page descriptors persist only canonical supported formats', () => {
  const page = new SdspaPageDescriptor({
    target: '#app',
    layoutTarget: '#rn-layout',
    view: 'pages.account',
    format: 'md',
    html: '<h1>Account</h1>',
  });

  assert.equal(page.format, 'markdown');
  assert.equal(page.toJSON().format, 'markdown');
  assert.equal(page.toJSON().viewFormat, 'markdown');

  assert.throws(
    () => new SdspaPageDescriptor({
      target: '#app',
      layoutTarget: '#rn-layout',
      view: 'pages.account',
      format: 'pdf',
      html: '',
    }),
    (error) => error?.code === 'SDSPA_VIEW_FORMAT_UNSUPPORTED',
  );
});
