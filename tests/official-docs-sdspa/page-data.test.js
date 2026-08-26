'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import docsConfig from '../../config/docs.js';
import { DocsCatalog } from '../../app/Services/Docs/DocsCatalog.js';
import { DocsNavigation } from '../../app/Services/Docs/DocsNavigation.js';
import { createDocsPageData, createRuntimeConfig } from '../../app/Services/Docs/DocsPageData.js';

const catalog = new DocsCatalog(docsConfig);
const runtime = { config: docsConfig, catalog, navigation: new DocsNavigation(catalog, docsConfig) };

test('full-page Live receives the complete documentation shell data', () => {
  const entry = catalog.resolveId('live-interactive-example');
  const data = createDocsPageData(runtime, entry);
  assert.equal(data.docsLayoutTarget, '#rn-docs-layout');
  assert.equal(data.docsTarget, '#app');
  assert.match(data.sidebarHtml, /Live Components/);
  assert.equal(JSON.parse(data.runtimeConfigJson).sdspa.navigation.allowedPrefixes[0], '/docs');
});

test('runtime config assigns one owner to navigation and one to Live transport', () => {
  const config = createRuntimeConfig(runtime, catalog.resolveId('live'));
  assert.equal(config.sdspa.navigation.interceptLinks, true);
  assert.equal(config.live.spa.enabled, false);
  assert.equal(config.live.protocol.version, 3);
});
