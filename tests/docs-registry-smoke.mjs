import assert from 'node:assert/strict';
import docsConfig from '../config/docs.js';
import { resolveDocsShell } from '../src/view/docs/registry.js';

function resolve(docPath) {
  return resolveDocsShell(docsConfig, {
    viewName: `docs/${docPath || 'index'}`,
    data: { docPath, title: docPath || 'Documentation' },
    compiled: { meta: {}, title: docPath || 'Documentation' },
  });
}

const root = resolve('');
assert.equal(root.docsNodeKey, 'framework');
assert.equal(root.docsChrome.logo.text, 'RawNode');

const http = resolve('http/requests');
assert.equal(http.docsNodeKey, 'framework.http');
assert.equal(http.docsChrome.logo.text, 'RawNode HTTP');

const routing = resolve('http/routing/advanced/pipelines/caching');
assert.equal(routing.docsNodeKey, 'framework.http.routing');
assert.equal(routing.docsChrome.logo.text, 'RawNode Router');
assert.ok(routing.docsNavTree.length > 0);

const admin = resolve('rawmongo/admin/observability');
assert.equal(admin.docsNodeKey, 'framework.rawmongo.admin');
assert.equal(admin.docsChrome.logo.text, 'RawMongo Admin');
assert.equal(
  admin.docsSidebar.footer,
  'components/docs/rawmongo/admin/sidebar/footer',
);
assert.equal(
  admin.docsSlots.sidebarAfterMeta,
  'components/docs/rawmongo/admin/sidebar/quick-links',
);
assert.ok(admin.docsTrail.length === 3);

console.log('RawNode Docs dynamic-shell smoke test passed.');