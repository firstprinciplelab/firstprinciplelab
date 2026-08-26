import assert from 'node:assert/strict';

import {
  createRawMongoSidebar,
} from '../config/docs/menus/rawmongo/index.js';

import {
  RAWMONGO_SUBMODULES,
} from '../config/docs/menus/rawmongo/catalog.js';

// Deliberately hostile environment values. showAll must override all of them.
process.env.DOCS_RAWMONGO_HIDDEN_MODULES = RAWMONGO_SUBMODULES
  .slice(0, 8)
  .map((entry) => entry.slug)
  .join(',');
process.env.DOCS_RAWMONGO_SHOW_MAIN_FEATURES = 'false';
process.env.DOCS_RAWMONGO_SHOW_QUICK_START = 'false';
process.env.DOCS_RAWMONGO_SHOW_ARCHITECTURE = 'false';
process.env.DOCS_RAWMONGO_SHOW_CONFIGURATION = 'false';
process.env.DOCS_RAWMONGO_SHOW_REFERENCE = 'false';

const menu = createRawMongoSidebar({
  version: '1.x',
  docsRoot: '/docs/1.x',
  basePath: '/docs/1.x/rawmongo',
  showAll: true,
  respectEnvironment: false,
});

const hrefs = new Set(menu.map((item) => item?.href).filter(Boolean));

assert.equal(RAWMONGO_SUBMODULES.length, 17);

for (const entry of RAWMONGO_SUBMODULES) {
  assert.equal(
    hrefs.has(`/docs/1.x/rawmongo/${entry.slug}`),
    true,
    `Expected visible RawMongo module '${entry.slug}'.`,
  );
}

for (const href of [
  '/docs/1.x/rawmongo',
  '/docs/1.x/rawmongo/main-features',
  '/docs/1.x/rawmongo/quick-start',
  '/docs/1.x/rawmongo/architecture',
  '/docs/1.x/rawmongo/configuration',
  '/docs/1.x/api/rawmongo',
  '/docs/1.x/rawmongo/reference/errors',
  '/docs/1.x/rawmongo/reference/configuration',
]) {
  assert.equal(hrefs.has(href), true, `Expected visible link '${href}'.`);
}

assert.equal(Object.isFrozen(menu), true);

console.log('RawMongo complete sidebar smoke test passed.', {
  nodes: menu.length,
  submodules: RAWMONGO_SUBMODULES.length,
});