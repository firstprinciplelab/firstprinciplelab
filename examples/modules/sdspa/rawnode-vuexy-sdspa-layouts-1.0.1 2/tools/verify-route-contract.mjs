#!/usr/bin/env node
'use strict';

import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const routeFile = path.join(root, 'routes/docs.js');
const source = await readFile(routeFile, 'utf8');

if (!/import\s*\{\s*Router\s*\}\s*from\s*['"]#Router['"]\s*;/.test(source)) {
  throw new Error("routes/docs.js must import the named Router facade from '#Router'.");
}
if (/import\s+Router\s+from\s*['"]#Router['"]/.test(source)) {
  throw new Error("routes/docs.js must not request a default '#Router' export.");
}

const fixture = await mkdtemp(path.join(tmpdir(), 'rawnode-vuexy-routes-'));
try {
  await mkdir(path.join(fixture, 'routes'), { recursive: true });
  await mkdir(path.join(fixture, 'app/Http/Controllers/Docs'), { recursive: true });
  await mkdir(path.join(fixture, 'app/Services/Docs'), { recursive: true });
  await mkdir(path.join(fixture, 'config'), { recursive: true });

  await writeFile(path.join(fixture, 'package.json'), `${JSON.stringify({
    private: true,
    type: 'module',
    imports: { '#Router': './RouterFacade.js' },
  }, null, 2)}\n`);

  await writeFile(path.join(fixture, 'RouterFacade.js'), `
    const calls = [];
    export const Router = {
      calls,
      get(path, handler) { calls.push({ path, handler }); return this; },
    };
  `);

  await cp(routeFile, path.join(fixture, 'routes/docs.js'));
  await cp(
    path.join(root, 'app/Http/Controllers/Docs/DocsController.js'),
    path.join(fixture, 'app/Http/Controllers/Docs/DocsController.js'),
  );
  await cp(
    path.join(root, 'app/Services/Docs/DocsNavigation.js'),
    path.join(fixture, 'app/Services/Docs/DocsNavigation.js'),
  );
  await cp(
    path.join(root, 'config/docs-navigation.js'),
    path.join(fixture, 'config/docs-navigation.js'),
  );

  await import(`${pathToFileURL(path.join(fixture, 'routes/docs.js')).href}?verify=${Date.now()}`);
  const facade = await import(pathToFileURL(path.join(fixture, 'RouterFacade.js')).href);
  const paths = facade.Router.calls.map((entry) => entry.path);
  const expected = [
    '/docs',
    '/docs/:version',
    '/docs/:version/:module',
    '/docs/:version/:module/:page',
    '/docs/:version/:module/:section/:page',
  ];
  if (JSON.stringify(paths) !== JSON.stringify(expected)) {
    throw new Error(`Unexpected docs route registration: ${JSON.stringify(paths)}`);
  }
} finally {
  await rm(fixture, { recursive: true, force: true });
}

process.stdout.write('RawNode docs route facade contract: OK\n');
