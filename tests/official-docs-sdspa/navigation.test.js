'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import docsConfig from '../../config/docs.js';
import { DocsCatalog } from '../../app/Services/Docs/DocsCatalog.js';
import { DocsNavigation } from '../../app/Services/Docs/DocsNavigation.js';

const catalog = new DocsCatalog(docsConfig);
const navigation = new DocsNavigation(catalog, docsConfig);

test('sidebar marks one canonical active item and uses SDSPA links', () => {
  const html = navigation.renderSidebar('/docs/1.x/live/components');
  assert.match(html, /data-rn-sdspa/);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /Live Components/);
});

test('breadcrumbs and pager remain server-rendered', () => {
  const page = catalog.resolveId('live-components');
  assert.match(navigation.renderBreadcrumbs(page), /Breadcrumb/);
  assert.match(navigation.renderPreviousNext(page), /Previous/);
  assert.match(navigation.renderPreviousNext(page), /Next/);
});
