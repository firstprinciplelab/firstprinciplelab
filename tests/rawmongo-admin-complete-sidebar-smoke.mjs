import assert from 'node:assert/strict';

process.env.DOCS_RAWMONGO_ADMIN_SHOW_LANDING = 'false';
process.env.DOCS_RAWMONGO_ADMIN_HIDDEN_PAGES = [
  'main-features',
  'core-philosophy',
  'mental-model',
  'security',
  'performance',
  'observability',
  'production-runbooks',
  'contract-tests',
  'source',
].join(',');
process.env.DOCS_RAWMONGO_ADMIN_DISABLED_PAGES = 'configuration,command,faq';

const {
  RAWMONGO_ADMIN_PAGES,
} = await import('../config/docs/menus/rawmongo/admin/catalog.js');

const {
  createRawMongoAdminSidebar,
} = await import('../config/docs/menus/rawmongo/admin/index.js');

function flatten(items, output = []) {
  for (const item of items || []) {
    output.push(item);
    if (Array.isArray(item.children)) flatten(item.children, output);
  }
  return output;
}

const menu = createRawMongoAdminSidebar({
  version: '1.x',
  docsRoot: '/docs/1.x',
  rawMongoBase: '/docs/1.x/rawmongo',
  basePath: '/docs/1.x/rawmongo/admin',
  showAll: true,
  respectEnvironment: false,
});

const nodes = flatten(menu);
const byId = new Map(nodes.map((node) => [node.id, node]));

assert.equal(RAWMONGO_ADMIN_PAGES.length, 23);

for (const page of RAWMONGO_ADMIN_PAGES) {
  const node = byId.get(page.id);
  assert.ok(node, `Missing menu node for ${page.slug}`);
  assert.equal(node.hidden, false, `${page.slug} should be visible`);
  assert.equal(node.disabled, false, `${page.slug} should be enabled`);

  const expected = page.path
    ? `/docs/1.x/rawmongo/admin/${page.path}`
    : '/docs/1.x/rawmongo/admin';

  assert.equal(node.href, expected, `${page.slug} has wrong href`);
}

assert.ok(Object.isFrozen(menu), 'Menu must be frozen');
assert.ok(Object.isFrozen(menu[0]), 'Menu nodes must be frozen');

console.log('RawMongo Admin complete sidebar smoke test passed.', {
  pages: RAWMONGO_ADMIN_PAGES.length,
  nodes: nodes.length,
});