'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import docs from '../../config/docs/index.js';

import {
  SDSPA_HANDBOOK_GROUPS,
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_PAGES,
  sdspaHandbookPage,
  validateSdspaDocsCatalog,
} from '../../config/docs/menus/sdspa/catalog.js';

import {
  createSdspaSidebar,
  createSdspaCookbookSidebar,
  createSdspaTroubleshootingSidebar,
  createSdspaApiSidebar,
} from '../../config/docs/menus/sdspa/index.js';

function flatten(items, output = []) {
  for (const item of items || []) {
    output.push(item);
    if (Array.isArray(item?.children)) flatten(item.children, output);
  }
  return output;
}

test('SDSPA handbook catalog is a complete deterministic 50-page sequence', () => {
  assert.equal(validateSdspaDocsCatalog(), true);
  assert.equal(SDSPA_HANDBOOK_GROUPS.length, 8);
  assert.equal(SDSPA_HANDBOOK_PAGES.length, 50);
  assert.deepEqual(
    SDSPA_HANDBOOK_PAGES.map((page) => page.chapter),
    Array.from({ length: 50 }, (_, index) => index + 1),
  );
  assert.equal(SDSPA_HANDBOOK_PAGES[0].view, 'docs.sdspa.index');
  assert.equal(
    SDSPA_HANDBOOK_PAGES.at(-1).path,
    'production/operations',
  );
});

test('SDSPA page lookup resolves canonical aliases', () => {
  assert.equal(sdspaHandbookPage('home')?.chapter, 1);
  assert.equal(sdspaHandbookPage('studio/recursive-generation')?.chapter, 46);
  assert.equal(sdspaHandbookPage('production/observability')?.chapter, 50);
});

test('complete SDSPA sidebar contains every handbook page exactly once', () => {
  const menu = createSdspaSidebar({
    showAll: true,
    respectEnvironment: false,
  });
  const nodes = flatten(menu);
  const ids = nodes.map((node) => node.id).filter(Boolean);

  for (const page of SDSPA_HANDBOOK_PAGES) {
    assert.equal(
      ids.filter((id) => id === page.id).length,
      1,
      `missing or duplicate menu item ${page.id}`,
    );
  }
});

test('SDSPA sidebar rebases to another documentation version', () => {
  const menu = createSdspaSidebar({
    version: '2.x',
    docsRoot: '/docs/2.x',
    basePath: '/docs/2.x/sdspa',
    showAll: true,
    respectEnvironment: false,
  });
  const introduction = flatten(menu).find((item) => item.id === 'sdspa-index');
  const protocol = flatten(menu).find((item) => item.id === 'sdspa-production-protocol');

  assert.equal(introduction.href, '/docs/2.x/sdspa');
  assert.equal(protocol.href, '/docs/2.x/sdspa/production/protocol');
});

test('current path opens the owning handbook group', () => {
  const menu = createSdspaSidebar({
    currentPath: '/docs/1.x/sdspa/lifecycle/events',
    showAll: true,
    respectEnvironment: false,
  });
  const group = flatten(menu).find(
    (item) => item.id === 'sdspa-group-browser-lifecycle',
  );
  const page = flatten(menu).find(
    (item) => item.id === 'sdspa-lifecycle-events',
  );

  assert.equal(group.isOpen, true);
  assert.equal(page.isActive, true);
});

test('companion contexts publish cookbook, troubleshooting, and API menus', () => {
  assert.ok(SDSPA_COMPANION_PAGES.cookbook.length >= 15);
  assert.ok(SDSPA_COMPANION_PAGES.troubleshooting.length >= 20);
  assert.ok(SDSPA_COMPANION_PAGES.api.length >= 25);

  assert.ok(createSdspaCookbookSidebar().length > 0);
  assert.ok(createSdspaTroubleshootingSidebar().length > 0);
  assert.ok(createSdspaApiSidebar().length > 0);
});

test('documentation registry publishes SDSPA and its child contexts', () => {
  assert.equal(docs.sections.sdspa.key, 'sdspa');
  assert.equal(docs.sections['sdspa-cookbook'].parent, 'sdspa');
  assert.equal(docs.sections['sdspa-troubleshooting'].parent, 'sdspa');
  assert.equal(docs.sections['sdspa-api'].parent, 'sdspa');
  assert.equal(docs.catalogs.sdspa.pages.length, 50);
  assert.equal(docs.menus.sdspa, docs.sections.sdspa.nav);
});
