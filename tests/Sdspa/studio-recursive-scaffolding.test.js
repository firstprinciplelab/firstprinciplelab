'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  SdspaArtifactPath,
  resolveSdspaArtifactPath,
} from '../../src/sdspa/studio/generation/SdspaArtifactPath.js';
import { SdspaGenerator } from '../../src/sdspa/studio/generation/SdspaGenerator.js';
import { createSdspaStudioCommands } from '../../src/sdspa/studio/console/SdspaStudioCommands.js';

function generatedPaths(kind, name, options = {}) {
  const generator = new SdspaGenerator({ root: process.cwd() });
  return Object.keys(generator.files(kind, name, options)).sort();
}

test('dot, slash, backslash, and namespace option resolve to one recursive artifact', () => {
  const slash = resolveSdspaArtifactPath('RawMongo/Admin/QuickStart');
  const dot = resolveSdspaArtifactPath('RawMongo.Admin.QuickStart');
  const backslash = resolveSdspaArtifactPath('RawMongo\\Admin\\QuickStart');
  const option = resolveSdspaArtifactPath('QuickStart', {
    namespace: 'RawMongo/Admin',
  });

  for (const value of [dot, backslash, option]) {
    assert.deepEqual(
      {
        id: value.id,
        routePath: value.routePath,
        viewPath: value.viewPath,
        qualifiedPascal: value.qualifiedPascal,
        namespacePascalPath: value.namespacePascalPath,
        kebabPath: value.kebabPath,
      },
      {
        id: slash.id,
        routePath: slash.routePath,
        viewPath: slash.viewPath,
        qualifiedPascal: slash.qualifiedPascal,
        namespacePascalPath: slash.namespacePascalPath,
        kebabPath: slash.kebabPath,
      },
    );
  }

  assert.equal(slash.id, 'raw-mongo.admin.quick-start');
  assert.equal(slash.routePath, '/raw-mongo/admin/quick-start');
  assert.equal(slash.viewPath, 'raw-mongo.admin.quick-start');
  assert.equal(slash.qualifiedPascal, 'RawMongoAdminQuickStart');
  assert.equal(slash.namespacePascalPath, 'RawMongo/Admin');
  assert.equal(slash.kebabPath, 'raw-mongo/admin/quick-start');
});

test('simple page generation remains backward compatible', () => {
  assert.deepEqual(
    generatedPaths('page', 'Restaurants'),
    [
      'app/Sdspa/Modules/RestaurantsModule.js',
      'app/Sdspa/Pages/Restaurants.js',
      'resources/assets/js/sdspa/app/modules/restaurants.js',
      'resources/views/sdspa/pages/restaurants.rnv',
      'routes/sdspa/restaurants.js',
    ],
  );
});

test('nested page generation creates recursive server, browser, view, route, story, and test targets', () => {
  const generator = new SdspaGenerator({ root: process.cwd() });
  const files = generator.files(
    'page',
    'RawMongo/Admin/QuickStart',
    {
      format: 'docs',
      all: true,
    },
  );

  assert.deepEqual(
    Object.keys(files).sort(),
    [
      'app/Sdspa/Modules/RawMongo/Admin/QuickStartModule.js',
      'app/Sdspa/Pages/RawMongo/Admin/QuickStart.js',
      'resources/assets/js/sdspa/app/modules/raw-mongo/admin/quick-start.js',
      'resources/sdspa/stories/pages/raw-mongo/admin/quick-start/default.js',
      'resources/views/sdspa/pages/raw-mongo/admin/quick-start.md',
      'routes/sdspa/raw-mongo/admin/quick-start.js',
      'tests/Sdspa/Pages/RawMongo/Admin/QuickStart.test.js',
    ],
  );

  const page = files['app/Sdspa/Pages/RawMongo/Admin/QuickStart.js'];
  const module = files['app/Sdspa/Modules/RawMongo/Admin/QuickStartModule.js'];
  const route = files['routes/sdspa/raw-mongo/admin/quick-start.js'];
  const browser = files['resources/assets/js/sdspa/app/modules/raw-mongo/admin/quick-start.js'];

  assert.match(page, /class RawMongoAdminQuickStart extends SdspaPageDefinition/);
  assert.match(page, /static id = "raw-mongo\.admin\.quick-start"/);
  assert.match(page, /static path = "\/raw-mongo\/admin\/quick-start"/);
  assert.match(page, /static view = "sdspa\.pages\.raw-mongo\.admin\.quick-start"/);
  assert.match(page, /#app\/Sdspa\/Modules\/RawMongo\/Admin\/QuickStartModule\.js/);

  assert.match(module, /class RawMongoAdminQuickStartModule extends SdspaModuleDefinition/);
  assert.match(module, /static id = "raw-mongo\.admin\.quick-start"/);
  assert.match(module, /\/assets\/js\/sdspa\/app\/modules\/raw-mongo\/admin\/quick-start\.js/);

  assert.match(route, /#app\/Sdspa\/Pages\/RawMongo\/Admin\/QuickStart\.js/);
  assert.match(route, /registerRawMongoAdminQuickStartSdspaRoute/);
  assert.match(route, /registerSdspaPage\(router, RawMongoAdminQuickStart\)/);

  assert.match(browser, /root\.dataset\.sdspaPage = "raw-mongo\.admin\.quick-start"/);
});

test('flat mode preserves the previous whole-name flattening behavior', () => {
  assert.deepEqual(
    generatedPaths(
      'page',
      'RawMongo/Admin/QuickStart',
      { flat: true },
    ),
    [
      'app/Sdspa/Modules/RawMongoAdminQuickStartModule.js',
      'app/Sdspa/Pages/RawMongoAdminQuickStart.js',
      'resources/assets/js/sdspa/app/modules/raw-mongo-admin-quick-start.js',
      'resources/views/sdspa/pages/raw-mongo-admin-quick-start.rnv',
      'routes/sdspa/raw-mongo-admin-quick-start.js',
    ],
  );
});

test('nested application generation creates a recursive application graph', () => {
  const files = generatedPaths('application', 'RawMongo/Admin');

  assert.deepEqual(files, [
    'app/Sdspa/Applications/RawMongo/AdminApplication.js',
    'app/Sdspa/Layouts/RawMongo/AdminLayout.js',
    'app/Sdspa/Modules/RawMongo/Admin/HomeModule.js',
    'app/Sdspa/Pages/RawMongo/Admin/HomePage.js',
    'resources/assets/js/sdspa/app/modules/raw-mongo/admin/home.js',
    'resources/sdspa/stories/applications/raw-mongo/admin/default.js',
    'resources/views/layouts/sdspa/raw-mongo/admin.rnv',
    'resources/views/sdspa/pages/raw-mongo/admin/home.rnv',
    'routes/sdspa/raw-mongo/admin.js',
    'tests/Sdspa/Applications/RawMongo/AdminApplication.test.js',
  ]);
});

test('all generator kinds preserve recursive namespaces', () => {
  const generator = new SdspaGenerator({ root: process.cwd() });
  const expected = {
    layout: 'app/Sdspa/Layouts/RawMongo/Admin/PanelLayout.js',
    region: 'app/Sdspa/Regions/RawMongo/Admin/Toolbar.js',
    module: 'app/Sdspa/Modules/RawMongo/Admin/InspectorModule.js',
    asset: 'app/Sdspa/Assets/RawMongo/Admin/ThemeAsset.js',
    form: 'app/Sdspa/Forms/RawMongo/Admin/SearchFlow.js',
    integration: 'app/Sdspa/Integrations/RawMongo/Admin/Live.js',
    view: 'resources/views/sdspa/pages/raw-mongo/admin/summary.rnv',
    policy: 'app/Sdspa/Policies/RawMongo/Admin/Manage.js',
    middleware: 'app/Sdspa/Middleware/RawMongo/Admin/Trace.js',
    listener: 'app/Sdspa/Listeners/RawMongo/Admin/Warm.js',
    story: 'resources/sdspa/stories/pages/raw-mongo/admin/quick-start/default.js',
    test: 'tests/Sdspa/Pages/RawMongo/Admin/QuickStart.test.js',
  };

  const names = {
    layout: 'RawMongo/Admin/Panel',
    region: 'RawMongo/Admin/Toolbar',
    module: 'RawMongo/Admin/Inspector',
    asset: 'RawMongo/Admin/Theme',
    form: 'RawMongo/Admin/Search',
    integration: 'RawMongo/Admin/Live',
    view: 'RawMongo/Admin/Summary',
    policy: 'RawMongo/Admin/Manage',
    middleware: 'RawMongo/Admin/Trace',
    listener: 'RawMongo/Admin/Warm',
    story: 'RawMongo/Admin/QuickStart',
    test: 'RawMongo/Admin/QuickStart',
  };

  for (const [kind, target] of Object.entries(expected)) {
    const files = generator.files(kind, names[kind]);
    assert.ok(Object.prototype.hasOwnProperty.call(files, target), `${kind} should generate ${target}`);
  }
});

test('unsafe and ambiguous recursive names fail closed', () => {
  const invalid = [
    '../QuickStart',
    '/RawMongo/Admin',
    'RawMongo//Admin',
    'RawMongo..Admin',
    'RawMongo/__proto__/QuickStart',
    'RawMongo/constructor/QuickStart',
  ];

  for (const name of invalid) {
    assert.throws(
      () => new SdspaArtifactPath(name),
      (error) => String(error?.code || '').startsWith('SDSPA_ARTIFACT_'),
      name,
    );
  }
});

test('recursive generation writes nested directories atomically', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-sdspa-recursive-'));

  try {
    const generator = new SdspaGenerator({ root });
    const result = await generator.make(
      'page',
      'RawMongo/Admin/QuickStart',
      {
        format: 'markdown',
        withoutModule: true,
        all: true,
      },
    );

    assert.equal(result.ok, true);
    assert.equal(result.dryRun, false);

    const page = path.join(root, 'app/Sdspa/Pages/RawMongo/Admin/QuickStart.js');
    const view = path.join(root, 'resources/views/sdspa/pages/raw-mongo/admin/quick-start.md');
    const route = path.join(root, 'routes/sdspa/raw-mongo/admin/quick-start.js');

    for (const file of [page, view, route]) {
      assert.equal((await stat(file)).isFile(), true);
    }

    assert.match(await readFile(page, 'utf8'), /static modules = \[\]/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('make:sdspa-page forwards namespace and flat options', async () => {
  const calls = [];
  const manager = {
    async generate(kind, name, options) {
      calls.push({ kind, name, options });
      return { ok: true };
    },
    generator: {
      describe() {
        return { ok: true };
      },
    },
  };

  const command = createSdspaStudioCommands({ manager })
    .find((entry) => entry.name === 'make:sdspa-page');

  await command.handle({
    _: ['QuickStart'],
    namespace: 'RawMongo/Admin',
    flat: false,
    docs: true,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].kind, 'page');
  assert.equal(calls[0].name, 'QuickStart');
  assert.equal(calls[0].options.namespace, 'RawMongo/Admin');
  assert.equal(calls[0].options.flat, false);
  assert.equal(calls[0].options.format, 'docs');
});

test('sdspa:scaffold:explain exposes the recursive plan without writes', async () => {
  const generator = new SdspaGenerator({ root: process.cwd() });
  const manager = { generator };
  const command = createSdspaStudioCommands({ manager })
    .find((entry) => entry.name === 'sdspa:scaffold:explain');

  const result = await command.handle({
    _: ['RawMongo.Admin.QuickStart'],
    kind: 'page',
  });

  assert.equal(result.ok, true);
  assert.equal(result.artifact.id, 'raw-mongo.admin.quick-start');
  assert.ok(result.generated.includes('app/Sdspa/Pages/RawMongo/Admin/QuickStart.js'));
});
