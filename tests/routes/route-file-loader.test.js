'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import RouteFileLoader from '../../src/routes/core/RouteFileLoader.js';

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'rawnode-route-loader-'));
  t.after(async () => {
    delete globalThis.__rawnodeRouteSideEffect;
    delete globalThis.__rawnodeRouteRegistrarCalls;
    await rm(root, { recursive: true, force: true });
  });
  return root;
}

test('side-effect route module may default-export a callable Router facade', async (t) => {
  const root = await fixture(t);
  const file = path.join(root, 'web.js');

  await writeFile(file, `
    globalThis.__rawnodeRouteSideEffect =
      (globalThis.__rawnodeRouteSideEffect || 0) + 1;

    class Facade {
      static getAccessor() { return 'router'; }
      static resolveFacadeInstance() { return null; }
      static setApplication() {}
    }

    const Router = new Proxy(Facade, {});
    export default Router;
  `);

  const loader = new RouteFileLoader({
    rootPath: root,
  });

  const result = await loader.load([
    {
      protocol: 'http',
      file: 'web.js',
      required: true,
    },
  ]);

  assert.equal(globalThis.__rawnodeRouteSideEffect, 1);
  assert.equal(result.loaded.length, 1);
  assert.equal(result.loaded[0].registration.invoked, false);
  assert.equal(
    result.loaded[0].registration.reason,
    'default-export-is-facade',
  );
});

test('plain default registrar remains compatible in auto mode', async (t) => {
  const root = await fixture(t);
  const file = path.join(root, 'registrar.js');

  await writeFile(file, `
    export default function register(manager, metadata) {
      globalThis.__rawnodeRouteRegistrarCalls = {
        manager,
        metadata,
      };
    }
  `);

  const manager = { id: 'routes.manager' };
  const loader = new RouteFileLoader({ rootPath: root });

  const result = await loader.load([
    {
      protocol: 'ws',
      file: 'registrar.js',
      required: true,
    },
  ], {
    context: manager,
  });

  assert.equal(result.loaded[0].registration.invoked, true);
  assert.equal(globalThis.__rawnodeRouteRegistrarCalls.manager, manager);
  assert.equal(
    globalThis.__rawnodeRouteRegistrarCalls.metadata.protocol,
    'ws',
  );
});

test('registrar failures are distinct from import failures', async (t) => {
  const root = await fixture(t);

  await writeFile(
    path.join(root, 'registrar-failure.js'),
    `export default function register() { throw new Error('registrar exploded'); }`,
  );

  await writeFile(
    path.join(root, 'import-failure.js'),
    `throw new Error('module evaluation exploded');`,
  );

  const loader = new RouteFileLoader({ rootPath: root });

  await assert.rejects(
    () => loader.load([
      {
        protocol: 'http',
        file: 'registrar-failure.js',
        required: true,
      },
    ], { reload: true }),
    (error) => {
      assert.equal(error.code, 'ROUTE_FILE_REGISTRAR_FAILED');
      assert.equal(error.cause?.message, 'registrar exploded');
      assert.equal(error.details?.phase, 'registration');
      return true;
    },
  );

  await assert.rejects(
    () => loader.load([
      {
        protocol: 'http',
        file: 'import-failure.js',
        required: true,
      },
    ], { reload: true }),
    (error) => {
      assert.equal(error.code, 'ROUTE_FILE_IMPORT_FAILED');
      assert.equal(error.cause?.message, 'module evaluation exploded');
      assert.equal(error.details?.phase, 'import');
      return true;
    },
  );
});
