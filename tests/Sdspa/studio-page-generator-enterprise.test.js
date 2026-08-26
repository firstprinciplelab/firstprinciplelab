'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

import {
  SDSPA_STUDIO_PAGE_GENERATOR_SCHEMA,
  inferSdspaLayoutTarget,
  pageTemplate,
  moduleDefinitionTemplate,
  routeTemplate,
  viewTemplate,
  layoutViewTemplate,
  storyTemplate,
} from '../../src/sdspa/studio/generation/SdspaTemplates.js';
import { SdspaGenerator } from '../../src/sdspa/studio/generation/SdspaGenerator.js';
import { createSdspaStudioCommands } from '../../src/sdspa/studio/console/SdspaStudioCommands.js';
import { SdspaPageDefinition } from '../../src/sdspa/studio/contracts/SdspaPageDefinition.js';
import {
  SDSPA_PAGE_ROUTE_REGISTRAR_SCHEMA,
  registerSdspaPage,
} from '../../src/sdspa/studio/routing/registerSdspaPage.js';

function checkSyntax(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--check', file], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${file} failed syntax validation:\n${stderr}`));
    });
  });
}

test('SDSPA Studio page templates use canonical RawNode View syntax', () => {
  assert.equal(SDSPA_STUDIO_PAGE_GENERATOR_SCHEMA, 5);

  const rnv = viewTemplate('MyFirstPage', { format: 'rnv' });
  assert.match(rnv, /\{\{ content \|\| '' \}\}/);
  assert.doesNotMatch(rnv, /\{\{\{/);

  const markdown = viewTemplate('MyFirstPage', { format: 'markdown' });
  assert.match(markdown, /format: markdown/);
  assert.doesNotMatch(markdown, /^modules:/m);

  const layout = layoutViewTemplate('Application');
  assert.match(layout, /\{!! slot \|\| content \|\| '' !!\}/);
  assert.doesNotMatch(layout, /\{\{\{/);
});

test('generated page definitions own concrete module definitions', () => {
  const source = pageTemplate('MyFirstPage', {
    layout: 'layouts.sdspa.docs',
  });

  assert.match(source, /import MyFirstPageModule from/);
  assert.match(source, /static modules = \[\s*MyFirstPageModule,/);
  assert.match(source, /static layoutTarget = ["']#rn-docs-layout["'];/);

  const moduleSource = moduleDefinitionTemplate('MyFirstPage');
  assert.match(
    moduleSource,
    /static specifier = ["']\/assets\/js\/sdspa\/app\/modules\/my-first-page\.js["'];/,
  );
});

test('generated route registrars are concise application code', () => {
  const source = routeTemplate('ChatForum');

  assert.match(source, /import \{ registerSdspaPage \} from/);
  assert.match(source, /return registerSdspaPage\(router, ChatForum\);/);
  assert.doesNotMatch(source, /createPageContext/);
  assert.doesNotMatch(source, /resolveData/);
  assert.doesNotMatch(source, /middleware:/);
  assert.ok(source.split('\n').length < 12);
});

test('registerSdspaPage compiles the complete page contract once', async () => {
  assert.equal(SDSPA_PAGE_ROUTE_REGISTRAR_SCHEMA, 2);

  class ExamplePage extends SdspaPageDefinition {
    static id = 'example.page';
    static version = '1.2.3';
    static path = '/example/:id';
    static view = 'sdspa.pages.example';
    static format = 'rnv';
    static layout = 'layouts.app';
    static target = '#app';
    static layoutTarget = '#rn-layout';
    static middleware = ['web'];
    static assets = ['example-style'];
    static modules = [];
    static regions = ['example-toolbar'];
    static morph = false;
    static preserveScroll = true;
    static async data({ params, routeName, tenant }) {
      return { title: 'Example', id: params.id, routeName, tenantId: tenant?.id || null };
    }
    static title({ data }) { return data?.title || 'Fallback'; }
    static head({ data }) { return { meta: { title: data?.title } }; }
  }

  const captured = {};
  const route = {
    routeName: null,
    name(value) { this.routeName = value; return this; },
  };
  const router = {
    sdspa(pathname, view, options) {
      Object.assign(captured, { pathname, view, options });
      return route;
    },
  };

  const result = registerSdspaPage(router, ExamplePage);
  assert.equal(result, route);
  assert.equal(route.routeName, 'example.page');
  assert.equal(captured.pathname, '/example/:id');
  assert.equal(captured.view, 'sdspa.pages.example');
  assert.equal(captured.options.layout, 'layouts.app');
  assert.deepEqual(captured.options.middleware, ['web']);
  assert.deepEqual(captured.options.assets, ['example-style']);
  assert.deepEqual(captured.options.regions, ['example-toolbar']);
  assert.equal(captured.options.morph, false);

  const req = {
    app: { id: 'app' },
    params: { id: '42' },
    query: { q: 'test' },
    routeName: 'example.page',
    user: { id: 'user-1' },
    tenant: { id: 'tenant-1' },
  };
  const data = await captured.options.props(req, {});
  assert.deepEqual(data, {
    title: 'Example',
    id: '42',
    routeName: 'example.page',
    tenantId: 'tenant-1',
  });
  assert.equal(await captured.options.title(req, {}, data), 'Example');
  assert.deepEqual(await captured.options.head(req, {}, data), {
    meta: { title: 'Example' },
  });
});

test('layout-target inference preserves canonical documentation shells', () => {
  assert.equal(inferSdspaLayoutTarget('layouts.sdspa.docs'), '#rn-docs-layout');
  assert.equal(inferSdspaLayoutTarget('layouts/docs'), '#rn-docs-layout');
  assert.equal(inferSdspaLayoutTarget('layouts.live.docs'), '#rn-docs-layout');
  assert.equal(inferSdspaLayoutTarget('layouts.sdspa.documentation'), '#rn-layout');
  assert.equal(inferSdspaLayoutTarget('layouts.app'), '#rn-layout');
});

test('dynamic route stories receive deterministic concrete URLs', () => {
  const story = storyTemplate('DocumentationPage', 'default', {
    path: '/docs/:slug',
    subjectId: 'documentation.show',
  });

  assert.match(story, /subject: "documentation\.show"/);
  assert.match(story, /url: "\/docs\/slug-example"/);
  assert.doesNotMatch(story, /:slug/);
});

test('make:sdspa-page forwards the expanded current generator options', async () => {
  const calls = [];
  const manager = {
    async generate(kind, name, options) {
      calls.push({ kind, name, options });
      return { ok: true };
    },
  };
  const command = createSdspaStudioCommands({ manager })
    .find((entry) => entry.name === 'make:sdspa-page');

  assert.equal(command.invocation, 'object-io');
  assert.match(command.signature, /\{--without-module\}/);
  assert.match(command.signature, /\{--layout-target=\}/);
  assert.match(command.signature, /\{--namespace=\}/);
  assert.match(command.signature, /\{--flat\}/);

  await command.handle({
    _: ['DocumentationPage'],
    id: 'documentation.show',
    path: '/docs/:slug',
    view: 'sdspa.pages.documentation-page',
    title: 'Documentation',
    layout: 'layouts.docs',
    'layout-target': '#rn-docs-layout',
    docs: true,
    'without-module': true,
    story: true,
    test: true,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, 'page');
  assert.equal(calls[0].name, 'DocumentationPage');
  assert.equal(calls[0].options.id, 'documentation.show');
  assert.equal(calls[0].options.format, 'docs');
  assert.equal(calls[0].options.layoutTarget, '#rn-docs-layout');
  assert.equal(calls[0].options.withoutModule, true);
  assert.equal(calls[0].options.withModule, false);
});

test('the real generator emits an immediately usable page artifact graph', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-page-generator-'));

  try {
    const generator = new SdspaGenerator({ root });
    const result = await generator.make('page', 'MyFirstPage', {
      path: '/my-first-page',
      layout: 'layouts.sdspa.docs',
      format: 'rnv',
      story: true,
      test: true,
    });

    assert.equal(result.ok, true);

    const pageFile = path.join(root, 'app/Sdspa/Pages/MyFirstPage.js');
    const routeFile = path.join(root, 'routes/sdspa/my-first-page.js');
    const moduleFile = path.join(root, 'app/Sdspa/Modules/MyFirstPageModule.js');
    const browserFile = path.join(root, 'resources/assets/js/sdspa/app/modules/my-first-page.js');
    const viewFile = path.join(root, 'resources/views/sdspa/pages/my-first-page.rnv');

    const [page, route, module, view] = await Promise.all([
      readFile(pageFile, 'utf8'),
      readFile(routeFile, 'utf8'),
      readFile(moduleFile, 'utf8'),
      readFile(viewFile, 'utf8'),
    ]);

    assert.match(page, /MyFirstPageModule/);
    assert.match(page, /#rn-docs-layout/);
    assert.match(route, /return registerSdspaPage\(router, MyFirstPage\);/);
    assert.match(module, /\/assets\/js\/sdspa\/app\/modules\/my-first-page\.js/);
    assert.doesNotMatch(view, /\{\{\{/);

    await Promise.all([
      checkSyntax(pageFile),
      checkSyntax(routeFile),
      checkSyntax(moduleFile),
      checkSyntax(browserFile),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('--without-module mode produces no orphan module artifacts', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-page-no-module-'));

  try {
    const generator = new SdspaGenerator({ root });
    await generator.make('page', 'StaticGuide', {
      format: 'docs',
      layout: 'layouts.docs',
      withoutModule: true,
    });

    const page = await readFile(
      path.join(root, 'app/Sdspa/Pages/StaticGuide.js'),
      'utf8',
    );
    const markdown = await readFile(
      path.join(root, 'resources/views/sdspa/pages/static-guide.md'),
      'utf8',
    );

    assert.match(page, /static modules = \[\];/);
    assert.doesNotMatch(page, /StaticGuideModule/);
    assert.doesNotMatch(markdown, /^modules:/m);

    await assert.rejects(
      readFile(path.join(root, 'app/Sdspa/Modules/StaticGuideModule.js')),
      /ENOENT/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
