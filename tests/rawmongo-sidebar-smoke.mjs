'use strict';

import assert from 'node:assert/strict';

import {
  createRawMongoSidebar,
  RAWMONGO_SIDEBAR,
} from '../config/docs/menus/rawmongo/index.js';

import {
  RAWMONGO_SUBMODULES,
  validateRawMongoCatalog,
} from '../config/docs/menus/rawmongo/catalog.js';

const EXPECTED = [
  'admin',
  'auth',
  'builder',
  'change-stream',
  'collection',
  'cursor',
  'db',
  'gridfs',
  'migrator',
  'model',
  'mongo',
  'mongo-client',
  'pool',
  'protocol',
  'schema',
  'session',
  'validator',
];

function flatten(items, out = []) {
  for (const item of items || []) {
    out.push(item);
    if (Array.isArray(item.children)) flatten(item.children, out);
  }
  return out;
}

validateRawMongoCatalog();

assert.equal(
  (await import('../config/docs/menus/rawmongo/catalog.js')).rawMongoSubmodule('authh')?.slug,
  'auth',
);
assert.equal(
  (await import('../config/docs/menus/rawmongo/catalog.js')).rawMongoSubmodule('MongoClient')?.slug,
  'mongo-client',
);

assert.equal(RAWMONGO_SUBMODULES.length, 17);
assert.deepEqual(
  RAWMONGO_SUBMODULES.map((item) => item.slug).sort(),
  EXPECTED.slice().sort(),
);

assert.ok(Object.isFrozen(RAWMONGO_SIDEBAR));
assert.ok(Object.isFrozen(RAWMONGO_SIDEBAR[0]));

const stable = createRawMongoSidebar({
  version: '1.x',
  docsRoot: '/docs/1.x',
  basePath: '/docs/1.x/rawmongo',
});

const next = createRawMongoSidebar({
  version: 'next',
  docsRoot: '/docs/next',
  basePath: '/docs/next/rawmongo',
  showArchitecture: false,
});

const stableFlat = flatten(stable);
const nextFlat = flatten(next);

for (const submodule of RAWMONGO_SUBMODULES) {
  const expectedHref = `/docs/1.x/rawmongo/${submodule.slug}`;
  assert.ok(
    stableFlat.some((item) => item.id === submodule.id && item.href === expectedHref),
    `Missing stable sidebar link ${expectedHref}`,
  );
}

assert.ok(
  nextFlat
    .filter((item) => item.href?.startsWith('/docs/'))
    .every((item) => item.href.startsWith('/docs/next')),
);

assert.ok(!nextFlat.some((item) => item.id === 'rawmongo-architecture'));

const hidden = createRawMongoSidebar({
  hiddenModules: ['protocol', 'pool'],
});

const hiddenFlat = flatten(hidden);
assert.ok(!hiddenFlat.some((item) => item.id === 'rawmongo-protocol'));
assert.ok(!hiddenFlat.some((item) => item.id === 'rawmongo-pool'));

console.log('RawMongo module sidebar smoke test passed.', {
  submodules: RAWMONGO_SUBMODULES.length,
  stableNodes: stableFlat.length,
  nextNodes: nextFlat.length,
});