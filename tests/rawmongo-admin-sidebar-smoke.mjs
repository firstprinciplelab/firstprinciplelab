'use strict';

import assert from 'node:assert/strict';

import {
  createRawMongoAdminSidebar,
  RAWMONGO_ADMIN_SIDEBAR,
} from '../config/docs/menus/rawmongo/admin/index.js';

import {
  RAWMONGO_ADMIN_PAGES,
  rawMongoAdminPage,
  validateRawMongoAdminCatalog,
} from '../config/docs/menus/rawmongo/admin/catalog.js';

const EXPECTED = [
  'index',
  'landing',
  'main-features',
  'core-philosophy',
  'mental-model',
  'exhaustive-api',
  'configuration',
  'command',
  'recipes',
  'reference',
  'integration',
  'service-provider',
  'security',
  'performance',
  'observability',
  'production-runbooks',
  'enterprise-adoption',
  'migration-playbooks',
  'contract-tests',
  'type-surface',
  'source',
  'final-audit',
  'faq',
];

function flatten(items, out = []) {
  for (const item of items || []) {
    out.push(item);
    if (Array.isArray(item.children)) flatten(item.children, out);
  }
  return out;
}

validateRawMongoAdminCatalog();

assert.equal(RAWMONGO_ADMIN_PAGES.length, 23);
assert.deepEqual(
  RAWMONGO_ADMIN_PAGES.map((item) => item.slug).sort(),
  EXPECTED.slice().sort(),
);

assert.equal(rawMongoAdminPage('commmand')?.slug, 'command');
assert.equal(rawMongoAdminPage('contract-test')?.slug, 'contract-tests');
assert.equal(rawMongoAdminPage('enterprize adoption')?.slug, 'enterprise-adoption');
assert.equal(rawMongoAdminPage('server-provider')?.slug, 'service-provider');
assert.equal(rawMongoAdminPage('type surface')?.slug, 'type-surface');

assert.ok(Object.isFrozen(RAWMONGO_ADMIN_SIDEBAR));
assert.ok(Object.isFrozen(RAWMONGO_ADMIN_SIDEBAR[0]));

const stable = createRawMongoAdminSidebar({
  version: '1.x',
  docsRoot: '/docs/1.x',
  rawMongoBase: '/docs/1.x/rawmongo',
  basePath: '/docs/1.x/rawmongo/admin',
});

const withLanding = createRawMongoAdminSidebar({
  version: '1.x',
  docsRoot: '/docs/1.x',
  rawMongoBase: '/docs/1.x/rawmongo',
  basePath: '/docs/1.x/rawmongo/admin',
  showLanding: true,
});

const next = createRawMongoAdminSidebar({
  version: 'next',
  docsRoot: '/docs/next',
  rawMongoBase: '/docs/next/rawmongo',
  basePath: '/docs/next/rawmongo/admin',
});

const stableFlat = flatten(stable);
const landingFlat = flatten(withLanding);
const nextFlat = flatten(next);

assert.ok(stableFlat.some((item) => item.id === 'rawmongo-admin-overview' && item.href === '/docs/1.x/rawmongo/admin'));
assert.ok(!stableFlat.some((item) => item.id === 'rawmongo-admin-landing'));
assert.ok(landingFlat.some((item) => item.id === 'rawmongo-admin-landing' && item.href === '/docs/1.x/rawmongo/admin/landing'));

for (const page of RAWMONGO_ADMIN_PAGES.filter((item) => item.optional !== true)) {
  const expectedHref = page.path
    ? `/docs/1.x/rawmongo/admin/${page.path}`
    : '/docs/1.x/rawmongo/admin';

  assert.ok(
    stableFlat.some((item) => item.id === page.id && item.href === expectedHref),
    `Missing stable Admin sidebar link ${expectedHref}`,
  );
}

assert.ok(
  nextFlat
    .filter((item) => item.href?.startsWith('/docs/'))
    .every((item) => item.href.startsWith('/docs/next')),
);

const hidden = createRawMongoAdminSidebar({
  hiddenPages: ['source', 'final-audit'],
});

const hiddenFlat = flatten(hidden);
assert.ok(!hiddenFlat.some((item) => item.id === 'rawmongo-admin-source'));
assert.ok(!hiddenFlat.some((item) => item.id === 'rawmongo-admin-final-audit'));

console.log('RawMongo Admin sidebar smoke test passed.', {
  catalogPages: RAWMONGO_ADMIN_PAGES.length,
  stableNodes: stableFlat.length,
  stableWithLandingNodes: landingFlat.length,
  nextNodes: nextFlat.length,
});