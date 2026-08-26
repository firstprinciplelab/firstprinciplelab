'use strict';

import assert from 'node:assert/strict';

import {
  RAWNODE_PRIMITIVE_MODULES,
  RAWNODE_PRIMITIVE_SLUGS,
  createPrimitiveModulesMenu,
  rawNodePrimitiveModule,
} from '../config/docs/menus/primitives/index.js';

import {
  createHomeSidebar,
} from '../config/docs/menus/home.js';

function flatten(items, out = []) {
  for (const item of items || []) {
    out.push(item);
    if (Array.isArray(item.children)) flatten(item.children, out);
  }
  return out;
}

function assertDeepFrozen(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  assert.equal(Object.isFrozen(value), true, 'Expected menu value to be frozen.');
  for (const child of Object.values(value)) assertDeepFrozen(child, seen);
}

assert.equal(
  RAWNODE_PRIMITIVE_MODULES.length,
  37,
  'The supplied primitive catalogue must contain exactly 37 modules.',
);

assert.equal(new Set(RAWNODE_PRIMITIVE_SLUGS).size, 37);

assert.equal(rawNodePrimitiveModule('rawnode-ws')?.slug, 'ws');
assert.equal(rawNodePrimitiveModule('websocket')?.slug, 'ws');
assert.equal(rawNodePrimitiveModule('filesystem')?.slug, 'fs');
assert.equal(rawNodePrimitiveModule('process manager')?.slug, 'pm');
assert.equal(rawNodePrimitiveModule('MongoDB')?.slug, 'rawmongo');
assert.equal(rawNodePrimitiveModule('reactive')?.slug, 'reactive');
assert.equal(rawNodePrimitiveModule('reactivity')?.slug, 'reactive');
assert.equal(rawNodePrimitiveModule('state-management')?.slug, 'reactive');

const primitives = createPrimitiveModulesMenu({
  version: '1.x',
  basePath: '/docs/1.x',
  showAll: true,
  respectEnvironment: false,
});

const primitiveNodes = flatten(primitives).filter(
  (node) => node.primitiveModule === true,
);

assert.equal(primitiveNodes.length, 37);
assert.deepEqual(
  primitiveNodes.map((node) => node.moduleSlug).sort(),
  [...RAWNODE_PRIMITIVE_SLUGS].sort(),
);

for (const node of primitiveNodes) {
  assert.equal(node.href, `/docs/1.x/${node.moduleSlug}`);
  assert.equal(node.packageName, `rawnode-${node.moduleSlug}`);
}

const nextPrimitives = createPrimitiveModulesMenu({
  version: 'next',
  basePath: '/docs/next',
  showAll: true,
});

for (const node of flatten(nextPrimitives).filter((item) => item.primitiveModule)) {
  assert.equal(node.href, `/docs/next/${node.moduleSlug}`);
}

const home = createHomeSidebar({
  version: '1.x',
  basePath: '/docs/1.x',
  showAllPrimitiveModules: true,
  showBenchmarks: true,
  showRoadmap: true,
});

const homeNodes = flatten(home);
const homePrimitiveNodes = homeNodes.filter((node) => node.primitiveModule);
assert.equal(homePrimitiveNodes.length, 37);

const ids = homeNodes.map((node) => node.id).filter(Boolean);
assert.equal(new Set(ids).size, ids.length, 'Home menu IDs must be unique.');

const internalHrefs = homeNodes
  .map((node) => node.href)
  .filter((href) => typeof href === 'string' && href.startsWith('/') && href !== '/');
assert.equal(
  new Set(internalHrefs).size,
  internalHrefs.length,
  'Home menu internal URLs must be unique.',
);

assertDeepFrozen(home);

console.log('RawNode primitive home-sidebar smoke test passed.', {
  primitiveModules: RAWNODE_PRIMITIVE_MODULES.length,
  primitiveGroups: primitives.length,
  homeNodes: homeNodes.length,
});