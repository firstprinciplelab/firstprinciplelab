'use strict';

import assert from 'node:assert/strict';

import {
  createPrimitiveModulesMenu,
  flattenPrimitiveMenu,
  RAWNODE_PRIMITIVE_MODULES,
  RAWNODE_PRIMITIVE_COUNT,
  rawNodePrimitiveModule,
} from '../config/docs/menus/primitives/index.js';

import {
  createHomeSidebar,
} from '../config/docs/menus/home.js';

function collect(items, out = []) {
  for (const item of items || []) {
    out.push(item);
    if (Array.isArray(item.children)) collect(item.children, out);
  }
  return out;
}

assert.equal(RAWNODE_PRIMITIVE_COUNT, 37);
assert.equal(RAWNODE_PRIMITIVE_MODULES.length, 37);

assert.equal(rawNodePrimitiveModule('rawnode-fs')?.slug, 'fs');
assert.equal(rawNodePrimitiveModule('filesystem')?.slug, 'fs');
assert.equal(rawNodePrimitiveModule('rawnode-ws')?.slug, 'ws');
assert.equal(rawNodePrimitiveModule('websocket')?.slug, 'ws');
assert.equal(rawNodePrimitiveModule('testing')?.slug, 'test');
assert.equal(rawNodePrimitiveModule('views')?.slug, 'view');
assert.equal(rawNodePrimitiveModule('reactive')?.slug, 'reactive');
assert.equal(rawNodePrimitiveModule('reactivity')?.slug, 'reactive');
assert.equal(rawNodePrimitiveModule('state-management')?.slug, 'reactive');

const hostileEnvironment = {
  DOCS_PRIMITIVES_HIDDEN_MODULES: 'rawmongo,http,foundation,ws,test',
  DOCS_PRIMITIVES_DISABLED_MODULES: 'auth,access,mail',
};

for (const [key, value] of Object.entries(hostileEnvironment)) {
  process.env[key] = value;
}

const stable = createPrimitiveModulesMenu({
  version: '1.x',
  basePath: '/docs/1.x',
  showAll: true,
  respectEnvironment: false,
});

const stableLinks = flattenPrimitiveMenu(stable);
assert.equal(stableLinks.length, 37);
assert.equal(new Set(stableLinks.map((item) => item.href)).size, 37);
assert.ok(stableLinks.every((item) => item.href.startsWith('/docs/1.x/')));
assert.ok(stableLinks.every((item) => Object.isFrozen(item)));
assert.ok(Object.isFrozen(stable));

const next = createPrimitiveModulesMenu({
  version: 'next',
  basePath: '/docs/next',
  showAll: true,
});

const nextLinks = flattenPrimitiveMenu(next);
assert.equal(nextLinks.length, 37);
assert.ok(nextLinks.every((item) => item.href.startsWith('/docs/next/')));

const home = createHomeSidebar({
  version: '1.x',
  basePath: '/docs/1.x',
  showRoadmap: true,
  showBenchmarks: true,
  showAllPrimitiveModules: true,
});

const homeNodes = collect(home);
const primitiveIds = new Set(RAWNODE_PRIMITIVE_MODULES.map((module) => module.id));
const homePrimitiveLinks = homeNodes.filter((item) =>
  primitiveIds.has(String(item.id || '')) && Boolean(item.href),
);

assert.equal(homePrimitiveLinks.length, 37);
assert.equal(new Set(homePrimitiveLinks.map((item) => item.href)).size, 37);
assert.ok(Object.isFrozen(home));

console.log('RawNode primitive-module home menu smoke test passed.', {
  primitiveModules: RAWNODE_PRIMITIVE_COUNT,
  primitiveGroups: stable.length,
  homeNodes: homeNodes.length,
});