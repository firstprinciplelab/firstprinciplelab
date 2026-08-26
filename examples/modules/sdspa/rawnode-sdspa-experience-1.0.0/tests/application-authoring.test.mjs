'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  SDSPA_CLEAR,
  SdspaApplicationDefinition,
  SdspaDescriptorCompiler,
  SdspaExperienceManager,
  SdspaPageDefinition,
  SdspaShellDefinition,
} from '../payload/src/sdspa/application/index.js';

function configuration(overrides = {}) {
  return {
    value: {
      enabled: true,
      layout: 'layouts.app',
      target: '#app',
      layoutTarget: '#rn-layout',
      morph: true,
      preserveScroll: true,
      titleStrategy: 'server',
      regions: [],
      middleware: ['web'],
      cache: { enabled: true, ttlMs: 30_000 },
      prefetch: { enabled: true },
      history: { enabled: true },
      focus: { restore: true },
      scroll: { restore: true },
      security: { sameOrigin: true },
      authoring: {
        enabled: true,
        defaultApplication: 'default',
        defaultShell: 'default',
        viewRoot: 'sdspa.pages',
        exposeOrigins: true,
        freezeOnBoot: false,
        applications: [],
        shells: [],
        pages: [],
        discovery: { enabled: false, maxFiles: 100, paths: { applications: 'app/Sdspa/Applications', shells: 'app/Sdspa/Layouts', pages: 'app/Sdspa/Pages' } },
        manifest: { enabled: false, required: false, path: 'storage/framework/sdspa/application-manifest.json' },
        limits: { maxApplications: 50, maxShells: 50, maxPages: 1000 },
      },
      diagnostics: { enabled: true },
      ...overrides,
    },
  };
}

function request(url = '/docs/about', extra = {}) {
  return {
    url,
    method: 'GET',
    headers: { host: 'localhost:3000' },
    params: {},
    user: { id: 'user-1' },
    tenant: { id: 'tenant-a' },
    ...extra,
  };
}

function makeCompiler() {
  const manager = new SdspaExperienceManager({ configuration: configuration() });
  manager.registerShell(new SdspaShellDefinition({
    id: 'docs',
    view: 'layouts.docs',
    target: '#rn-docs-layout',
    pageTarget: '#app',
    version: '2',
    compatibilityKey: 'rawnode.docs:v2',
    buildId: 'build-a',
    defaults: { preserveScroll: false, modules: ['shell-runtime'] },
  }));
  manager.registerApplication(new SdspaApplicationDefinition({
    id: 'docs',
    basePath: '/docs',
    shell: 'docs',
    routeNamePrefix: 'docs',
    defaults: { morph: false, assets: ['application.css'] },
    data: ({ tenant }) => ({ tenantId: tenant?.id || null }),
  }));
  return manager;
}

test('inline route, page class, and convention-only page compile to the same shell contract', async () => {
  const manager = makeCompiler();

  class AboutPage extends SdspaPageDefinition {
    static application = 'docs';
    static path = '/docs/about';
    static view = 'docs.about';
    static title = 'About';
    static data = ({ user }) => ({ userId: user?.id || null });
  }

  const classPage = await manager.compiler.compile({
    req: request(),
    routePath: '/docs/about',
    ComponentClass: AboutPage,
    options: {},
  });

  const inline = await manager.compiler.compile({
    req: request(),
    routePath: '/docs/about',
    ComponentClass: 'docs.about',
    options: { application: 'docs', title: 'About' },
  });

  const convention = await manager.compiler.compile({
    req: request('/docs/contact'),
    routePath: '/docs/contact',
    ComponentClass: null,
    options: { application: 'docs', title: 'Contact' },
  });

  for (const effective of [classPage, inline, convention]) {
    assert.equal(effective.options.layout, 'layouts.docs');
    assert.equal(effective.options.target, '#app');
    assert.equal(effective.options.layoutTarget, '#rn-docs-layout');
    assert.equal(effective.options.layoutVersion, '2');
    assert.equal(effective.options.layoutKey, 'rawnode.docs:v2');
    assert.equal(effective.options.buildId, 'build-a');
    assert.equal(effective.options.morph, false);
    assert.equal(effective.options.preserveScroll, false);
  }

  assert.equal(classPage.options.props.userId, 'user-1');
  assert.equal(classPage.options.props.tenantId, 'tenant-a');
  assert.equal(convention.options.view, 'sdspa.pages.docs.contact');
});

test('inheritance, explicit clearing, array append, and field origins are deterministic', async () => {
  const manager = makeCompiler();
  class ReportsPage extends SdspaPageDefinition {
    static application = 'docs';
    static path = '/docs/reports';
    static view = 'docs.reports';
    static modules = ['page-module'];
    static assets = ['page.css'];
    static cache = { ttlMs: 5_000 };
  }

  const route = {
    path: '/docs/reports',
    name: 'docs.reports',
    meta: {
      sdspaApplication: 'docs',
      sdspaDefaults: {
        modules: ['group-module'],
        cache: { private: true },
      },
    },
  };

  const effective = await manager.compiler.compile({
    req: request('/docs/reports', { route }),
    route,
    routePath: route.path,
    ComponentClass: ReportsPage,
    options: {
      modules: ['route-module'],
      assets: ['route.css'],
      requestOverrides: {
        modules: ['request-module'],
        transition: SDSPA_CLEAR,
      },
    },
  });

  assert.deepEqual(effective.options.modules, [
    'shell-runtime',
    'group-module',
    'page-module',
    'route-module',
    'request-module',
  ]);
  assert.deepEqual(effective.options.assets, ['application.css', 'page.css', 'route.css']);
  assert.equal(effective.options.cache.enabled, true);
  assert.equal(effective.options.cache.private, true);
  assert.equal(effective.options.cache.ttlMs, 5_000);
  assert.equal(effective.options.transition, null);
  assert.equal(effective.origins.transition.source, 'request');
  assert.equal(effective.origins.transition.action, 'clear');
  assert.equal(effective.origins.morph.source, 'application:docs');
});

test('authorization remains server-side and contexts do not leak between requests', async () => {
  const manager = makeCompiler();
  class PrivatePage extends SdspaPageDefinition {
    static application = 'docs';
    static path = '/docs/private/:id';
    static view = 'docs.private';
    static authorize = ({ user }) => user?.id === 'allowed';
    static data = ({ params }) => ({ recordId: params.id });
  }

  await assert.rejects(
    manager.compiler.compile({
      req: request('/docs/private/1', { user: { id: 'denied' }, params: { id: '1' } }),
      routePath: '/docs/private/:id',
      ComponentClass: PrivatePage,
      options: {},
    }),
    (error) => error.code === 'SDSPA_PAGE_FORBIDDEN',
  );

  const first = await manager.compiler.compile({
    req: request('/docs/private/1', { user: { id: 'allowed' }, params: { id: '1' } }),
    routePath: '/docs/private/:id',
    ComponentClass: PrivatePage,
    options: {},
  });
  const second = await manager.compiler.compile({
    req: request('/docs/private/2', { user: { id: 'allowed' }, params: { id: '2' } }),
    routePath: '/docs/private/:id',
    ComponentClass: PrivatePage,
    options: {},
  });

  assert.equal(first.options.props.recordId, '1');
  assert.equal(second.options.props.recordId, '2');
  assert.notEqual(first.context, second.context);
  assert.notEqual(first.options.props, second.options.props);
});

test('production manifest imports only bounded, fingerprinted definition modules', async () => {
  const temporary = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-manifest-'));
  const definitions = path.join(temporary, 'app', 'Sdspa');
  const sourceRoot = pathToFileURL(path.resolve('payload/src/sdspa/application/index.js')).href;
  try {
    await mkdir(path.join(definitions, 'Applications'), { recursive: true });
    await mkdir(path.join(definitions, 'Layouts'), { recursive: true });
    await mkdir(path.join(definitions, 'Pages'), { recursive: true });

    await writeFile(path.join(definitions, 'Applications', 'DocsApplication.js'), `
      import { SdspaApplicationDefinition } from ${JSON.stringify(sourceRoot)};
      export default class DocsApplication extends SdspaApplicationDefinition {
        static id = 'docs'; static basePath = '/docs'; static shell = 'docs';
      }
    `);
    await writeFile(path.join(definitions, 'Layouts', 'DocsLayout.js'), `
      import { SdspaShellDefinition } from ${JSON.stringify(sourceRoot)};
      export default class DocsLayout extends SdspaShellDefinition {
        static id = 'docs'; static view = 'layouts.docs'; static target = '#rn-docs-layout'; static pageTarget = '#app';
      }
    `);
    await writeFile(path.join(definitions, 'Pages', 'AboutPage.js'), `
      import { SdspaPageDefinition } from ${JSON.stringify(sourceRoot)};
      export default class AboutPage extends SdspaPageDefinition {
        static application = 'docs'; static path = '/docs/about'; static view = 'docs.about';
        static data = ({ user }) => ({ userId: user?.id || null });
      }
    `);

    const config = configuration({
      authoring: {
        enabled: true,
        defaultApplication: 'default',
        defaultShell: 'default',
        viewRoot: 'sdspa.pages',
        freezeOnBoot: false,
        applications: [], shells: [], pages: [],
        discovery: { enabled: true, maxFiles: 100, paths: { applications: 'app/Sdspa/Applications', shells: 'app/Sdspa/Layouts', pages: 'app/Sdspa/Pages' } },
        manifest: { enabled: true, required: false, path: 'storage/framework/sdspa/application-manifest.json' },
        limits: { maxApplications: 50, maxShells: 50, maxPages: 1000 },
      },
    });
    const first = new SdspaExperienceManager({ app: { rootPath: temporary }, configuration: config });
    await first.discover();
    const compiled = await first.compileManifest();
    assert.equal(compiled.manifest.schemaVersion, 2);
    assert.equal(compiled.manifest.definitions.length, 3);
    assert.ok(compiled.manifest.definitions.every((record) => record.fingerprint));

    const secondConfig = configuration({
      authoring: {
        ...config.value.authoring,
        discovery: { ...config.value.authoring.discovery, enabled: false },
        manifest: { ...config.value.authoring.manifest, required: true },
      },
    });
    const second = new SdspaExperienceManager({ app: { rootPath: temporary }, configuration: secondConfig });
    await second.loadManifest({ required: true });
    assert.ok(second.registry.application('docs'));
    assert.ok(second.registry.shell('docs'));
    assert.ok(second.registry.pageForPath('/docs/about'));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});

test('prepareView injects inherited application, shell, page, and navigation data before rendering', async () => {
  const manager = makeCompiler();
  manager.registerPage(new SdspaPageDefinition({
    id: 'docs-about',
    application: 'docs',
    path: '/docs/about',
    view: 'docs.about',
    title: 'About',
    data: ({ user }) => ({ pageUser: user?.id || null, overridden: 'page' }),
    layoutData: ({ tenant }) => ({ shellTenant: tenant?.id || null, overridden: 'layout' }),
  }));

  const req = request('/docs/about');
  const res = { locals: Object.create(null) };
  const prepared = await manager.prepareView({
    req,
    res,
    routePath: '/docs/about',
    source: 'docs.about',
    view: 'docs.about',
    data: {
      explicit: true,
      overridden: 'explicit',
    },
    options: {
      application: 'docs',
      menu: ({ currentPath }) => [{ label: 'About', href: currentPath }],
    },
  });

  assert.equal(prepared.options.layout, 'layouts.docs');
  assert.equal(prepared.data.tenantId, 'tenant-a');
  assert.equal(prepared.data.shellTenant, 'tenant-a');
  assert.equal(prepared.data.pageUser, 'user-1');
  assert.equal(prepared.data.explicit, true);
  assert.equal(prepared.data.overridden, 'explicit');
  assert.deepEqual(prepared.data.appMenu, [{ label: 'About', href: '/docs/about' }]);
  assert.equal(prepared.data.currentPath, '/docs/about');
  assert.equal(prepared.data.pageContext.currentPath, '/docs/about');
  assert.equal(prepared.data.__rnSdspaOptions, prepared.options);
  assert.equal(res.locals.pageContext.currentPath, '/docs/about');
});

test('page context exposes navigation mode, IDs, route matching, URL generation, and request-scoped resolution', async () => {
  const router = {
    url(name, params, query) {
      const id = encodeURIComponent(String(params.id));
      const search = query ? `?${new URLSearchParams(query)}` : '';
      return `/projects/${id}${search}`;
    },
  };
  const app = {
    resolve(key) {
      if (key === 'router') return router;
      if (key === 'config') return { get: () => 'RawNode' };
      if (key === 'projects') return { id: 'service' };
      return null;
    },
  };
  const manager = makeCompiler();
  manager.app = app;
  manager.compiler.app = app;
  const req = request('/docs/about?tab=details', {
    app,
    id: 'request-1',
    traceId: 'trace-1',
    headers: {
      host: 'localhost:3000',
      'x-rawnode-sdspa': '1',
    },
    route: { path: '/docs/about', name: 'docs.about', meta: {} },
  });
  const effective = await manager.compiler.compile({
    req,
    route: req.route,
    routePath: '/docs/about',
    ComponentClass: 'docs.about',
    options: { application: 'docs' },
  });
  const context = effective.context;

  assert.equal(context.isSdspaNavigation, true);
  assert.equal(context.isInitialRequest, false);
  assert.equal(context.requestId, 'request-1');
  assert.equal(context.traceId, 'trace-1');
  assert.equal(context.routeIs('docs.*'), true);
  assert.equal(context.routeIs('/docs/*'), true);
  assert.equal(context.urlFor('projects.show', { id: 42 }, { tab: 'activity' }), '/projects/42?tab=activity');
  assert.equal(context.resolve('projects').id, 'service');
});
