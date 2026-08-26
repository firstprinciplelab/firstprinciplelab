'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SDSPA_HANDBOOK_PAGES,
  SDSPA_COMPANION_PAGES,
  validateSdspaDocsCatalog,
} from '../../config/docs/menus/sdspa/catalog.js';

import {
  createSdspaSidebar,
  createSdspaCookbookSidebar,
  createSdspaTroubleshootingSidebar,
  createSdspaApiSidebar,
} from '../../config/docs/menus/sdspa/index.js';

import SdspaDocsController
  from '../../app/Http/Controllers/Docs/Sdspa/SdspaDocsController.js';

import {
  SDSPA_DOCUMENTATION,
  SDSPA_DOCS_PAGES,
  SDSPA_DOCS_PAGES_BY_CONTEXT,
  getSdspaDocumentationPage,
  sequenceForSdspaDocumentationPage,
} from '../../app/Support/Docs/SdspaDocumentationContext.js';

import {
  registerSdspaDocumentationRoutes,
} from '../../app/Support/Docs/SdspaDocumentationRoutes.js';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

test('route compiler is facade-independent and the route entry owns activation', async () => {
  const compilerSource = await readFile(
    path.resolve(root, 'app/Support/Docs/SdspaDocumentationRoutes.js'),
    'utf8',
  );
  const routeEntrySource = await readFile(
    path.resolve(root, 'routes/sdspa-docs.js'),
    'utf8',
  );

  assert.doesNotMatch(
    compilerSource,
    /from\s+['"]#Router['"]/u,
    'the pure route compiler must not import the Router facade',
  );
  assert.match(
    routeEntrySource,
    /from\s+['"]#Router['"]/u,
    'the route entry must own Router-facade activation',
  );
  assert.match(
    routeEntrySource,
    /registerSdspaDocumentationRoutes\(\s*Router,?\s*\)/u,
    'the route entry must activate the pure registrar with Router',
  );
});

function flatten(items, output = []) {
  for (const item of items || []) {
    output.push(item);
    if (Array.isArray(item.children)) flatten(item.children, output);
  }
  return output;
}

test('SDSPA documentation catalogue is complete and valid', () => {
  assert.equal(validateSdspaDocsCatalog(), true);
  assert.equal(SDSPA_HANDBOOK_PAGES.length, 50);
  assert.equal(SDSPA_COMPANION_PAGES.cookbook.length, 16);
  assert.equal(SDSPA_COMPANION_PAGES.troubleshooting.length, 22);
  assert.equal(SDSPA_COMPANION_PAGES.api.length, 26);
  assert.equal(SDSPA_DOCS_PAGES.length, 114);
});

test('every SDSPA documentation page has a controller method and source file', async () => {
  for (const page of SDSPA_DOCS_PAGES) {
    assert.equal(
      typeof SdspaDocsController.prototype[page.method],
      'function',
      `missing controller method ${page.method}`,
    );

    const source = path.resolve(root, page.source);
    await access(source);

    const content = await readFile(source, 'utf8');
    assert.ok(content.length >= 120, `${page.source} is unexpectedly small`);
    assert.match(content, /\n#\s+\S/u, `${page.source} requires an H1`);
  }
});

test('page lookup and previous/next sequencing are deterministic per context', () => {
  for (const page of SDSPA_DOCS_PAGES) {
    assert.equal(getSdspaDocumentationPage(page.id)?.id, page.id);
    assert.equal(getSdspaDocumentationPage(page.url)?.id, page.id);
    assert.equal(getSdspaDocumentationPage(page.method)?.id, page.id);

    const sequence = sequenceForSdspaDocumentationPage(page);
    assert.ok(sequence);
    assert.equal(sequence.current.id, page.id);
    assert.equal(sequence.total, SDSPA_DOCS_PAGES_BY_CONTEXT[page.contextName].length);
  }
});

test('all four sidebar contexts expose their canonical destinations', () => {
  const menus = [
    createSdspaSidebar({ showAll: true, respectEnvironment: false }),
    createSdspaCookbookSidebar(),
    createSdspaTroubleshootingSidebar(),
    createSdspaApiSidebar(),
  ];

  const hrefs = new Set(
    menus.flatMap((menu) => flatten(menu))
      .map((item) => item.href)
      .filter(Boolean),
  );

  for (const page of SDSPA_DOCS_PAGES) {
    assert.ok(hrefs.has(page.url), `sidebar is missing ${page.url}`);
  }
});

test('route registrar registers every canonical URL and route name once', () => {
  const routes = [];

  const router = {
    get(url, handler) {
      const record = { url, handler, name: null, metadata: null };
      routes.push(record);
      return {
        name(value) {
          record.name = value;
          return this;
        },
        meta(value) {
          record.metadata = value;
          return this;
        },
      };
    },
  };

  registerSdspaDocumentationRoutes(router, {
    expectedCount: 114,
  });

  assert.equal(routes.length, 114);
  assert.equal(new Set(routes.map((route) => route.url)).size, 114);
  assert.equal(new Set(routes.map((route) => route.name)).size, 114);

  for (const page of SDSPA_DOCS_PAGES) {
    const route = routes.find((entry) => entry.url === page.url);
    assert.ok(route, `missing route ${page.url}`);
    assert.equal(route.name, page.routeNameFull);
    assert.equal(route.handler[0], SdspaDocsController);
    assert.equal(route.handler[1], page.method);
    assert.equal(route.metadata.docsPage, page.id);
  }
});

test('controller renders a catalogue page through res.docs with the shared shell contract', async () => {
  let call = null;
  const req = {
    url: '/docs/1.x/sdspa/quick-start',
    query: {},
  };
  const res = {
    async docs(view, data, options) {
      call = { view, data, options };
      return call;
    },
  };

  const page = getSdspaDocumentationPage('sdspa-quick-start');
  const result = await SDSPA_DOCUMENTATION.render(req, res, page);

  assert.equal(result.view, 'docs.sdspa.quick-start');
  assert.equal(result.data.docsContext, 'sdspa');
  assert.equal(result.data.docsCurrentDocKey, 'sdspa/quick-start');
  assert.equal(result.options.layout, 'layouts/docs');
  assert.equal(result.options.target, '#app');
  assert.equal(result.options.layoutTarget, '#rn-docs-layout');
  assert.equal(result.options.sdspa, true);
});

test('format=md returns the raw Markdown representation', async () => {
  let call = null;
  const req = {
    url: '/docs/1.x/sdspa/api/browser-runtime?format=md',
    query: { format: 'md' },
  };
  const res = {
    async markdown(view, data, options) {
      call = { view, data, options };
      return call;
    },
  };

  const page = getSdspaDocumentationPage('sdspa-api-browser-runtime');
  const result = await SDSPA_DOCUMENTATION.render(req, res, page);

  assert.equal(result.view, 'docs.sdspa.api.browser-runtime');
  assert.equal(result.data.docsContext, 'sdspa-api');
  assert.equal(result.options.components, true);
});
