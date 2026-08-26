'use strict';

import assert from 'node:assert/strict';
import {
  SDSPA_HEADER,
  buildSdspaManifest,
  detectSdspaRequest,
  parseHtmlAttributes,
  setSdspaHeaders,
  toSdspaPayload,
} from '../src/http/sdspa/SdspaProtocol.js';

const request = {
  url: '/docs/1.x/rawmongo?__rawnode_sdspa=1',
  headers: {},
};
assert.equal(detectSdspaRequest(request).enabled, true);

const headers = new Map();
const response = {
  header(name, value) {
    headers.set(String(name), String(value));
    return this;
  },
  getHeader(name) {
    return headers.get(String(name));
  },
};

setSdspaHeaders(response, {
  target: '#app',
  layoutTarget: '#rn-docs-layout',
  layout: 'rawnode.docs.vuexy.vertical',
  morph: false,
  preserveScroll: true,
  title: 'RawMongo',
  regions: ['#layout-menu'],
  pageModules: ['docs'],
  build: 'test-build',
  trace: 'request-1',
});

assert.equal(headers.get(SDSPA_HEADER.ENABLED), '1');
assert.equal(headers.get(SDSPA_HEADER.ACCEPTED), '1');
assert.equal(headers.get(SDSPA_HEADER.MORPH), '0');
assert.equal(headers.get(SDSPA_HEADER.PAGE_MODULES), '["docs"]');
assert.equal(headers.get(SDSPA_HEADER.BUILD), 'test-build');
assert.match(headers.get('Vary'), /X-RawNode-SDSPA/);

const html = `<!doctype html>
<html lang="en" data-rn-layout-key="rawnode.docs.vuexy.vertical">
<head><title>Fixture</title><link rel="stylesheet" href="/fixture.css"></head>
<body class="docs" data-rn-docs-skin="node-emerald">
<main id="app" data-rn-page-modules="docs">Hello</main>
</body>
</html>`;

const manifest = buildSdspaManifest(html, {
  meta: {
    target: '#app',
    layoutTarget: '#rn-docs-layout',
    layout: 'rawnode.docs.vuexy.vertical',
    pageModules: ['docs'],
    build: 'test-build',
  },
});
assert.equal(manifest.htmlAttributes.lang, 'en');
assert.equal(manifest.bodyAttributes.class, 'docs');
assert.equal(manifest.bodyAttributes['data-rn-docs-skin'], 'node-emerald');
assert.deepEqual(manifest.pageModules, ['docs']);

const attributes = parseHtmlAttributes(
  'class="a b" data-test="1" disabled aria-label=Example',
);
assert.equal(attributes.class, 'a b');
assert.equal(attributes['data-test'], '1');
assert.equal(attributes.disabled, '');
assert.equal(attributes['aria-label'], 'Example');

const payload = toSdspaPayload(html, {
  meta: {
    target: '#app',
    layout: 'rawnode.docs.vuexy.vertical',
    pageModules: ['docs'],
  },
});
assert.match(payload, /data-rn-sdspa-head="1"/);
assert.match(payload, /__RAWNODE_SDSPA_MANIFEST__/);
assert.match(payload, /<main id="app"/);
assert.doesNotMatch(payload, /<!doctype html>/i);

console.log('RawNode SDSPA protocol tests passed.');
