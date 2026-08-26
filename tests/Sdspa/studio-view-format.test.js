'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { SdspaPageDefinition } from '../../src/sdspa/studio/contracts/SdspaPageDefinition.js';
import { SdspaPageValidator } from '../../src/sdspa/studio/validation/SdspaPageValidator.js';
import { SdspaGenerator } from '../../src/sdspa/studio/generation/SdspaGenerator.js';
import { SdspaPresetRegistry } from '../../src/sdspa/studio/generation/SdspaPresetRegistry.js';

class MarkdownPage extends SdspaPageDefinition {
  static id = 'account-settings';
  static path = '/account';
  static view = 'pages.account';
  static format = 'markdown';
}

test('Studio page definitions persist the canonical format', () => {
  const page = new MarkdownPage();
  assert.equal(page.format, 'markdown');
  assert.equal(page.toJSON().format, 'markdown');
  assert.equal(new SdspaPageValidator().validate(page).ok, true);
});

test('Studio rejects unsupported page formats', () => {
  const report = new SdspaPageValidator().validate({
    id: 'broken',
    path: '/broken',
    view: 'broken',
    format: 'pdf',
    target: '#app',
    layoutTarget: '#rn-layout',
    security: {},
  });
  assert.equal(report.ok, false);
  assert.equal(report.issues.some((issue) => issue.code === 'SDSPA_PAGE_VIEW_FORMAT_INVALID'), true);
});


test('Studio infers Markdown from an explicit view extension', () => {
  class ExtensionPage extends SdspaPageDefinition {
    static id = 'extension-page';
    static path = '/extension-page';
    static view = 'pages.extension-page.md';
  }

  const page = new ExtensionPage();
  assert.equal(page.format, 'markdown');
});

test('Studio validation rejects a declared format that conflicts with the view extension', () => {
  const report = new SdspaPageValidator().validate({
    id: 'mismatch',
    path: '/mismatch',
    view: 'pages.mismatch.md',
    format: 'rnv',
    target: '#app',
    layoutTarget: '#rn-layout',
    security: {},
  });

  assert.equal(report.ok, false);
  assert.equal(
    report.issues.some((issue) => issue.code === 'SDSPA_VIEW_FORMAT_EXTENSION_MISMATCH'),
    true,
  );
});

test('Markdown and docs generators emit matching source files and page contracts', () => {
  const presets = new SdspaPresetRegistry();
  const generator = new SdspaGenerator({ root: process.cwd(), presets });

  const markdown = generator.files('page', 'AccountSettings', {
    format: 'markdown',
    route: false,
  });
  assert.ok(markdown['resources/views/sdspa/pages/account-settings.md']);
  assert.match(markdown['resources/views/sdspa/pages/account-settings.md'], /modules: \[account-settings\]/);
  assert.match(markdown['app/Sdspa/Pages/AccountSettings.js'], /static format = 'markdown'/);

  const docs = generator.files('page', 'Guide', {
    preset: 'documentation',
    route: false,
  });
  assert.ok(docs['resources/views/sdspa/pages/guide.md']);
  assert.match(docs['app/Sdspa/Pages/Guide.js'], /static format = 'docs'/);
});
