'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);

test('official routes reuse HTTP for pages and Router.live for the interactive page', async () => {
  const source = await readFile(path.join(root, 'routes/official-docs.js'), 'utf8');
  assert.match(source, /export function registerOfficialDocsRoutes\(Router\)/);
  assert.match(source, /Router\.get\('\/docs\/:version'/);
  assert.match(source, /Router\.get\('\/docs\/:version\/:section\/:page'/);
  assert.match(source, /Router\.live\('\/docs\/1\.x\/live\/interactive-example'/);
  assert.match(source, /pageData: interactivePageData/);
});

test('existing route graph imports the docs routes after RawMongo-specific routes', async () => {
  const source = await readFile(path.join(root, 'routes/web.js'), 'utf8');
  const rawMongo = source.indexOf(".name('docs.rawmongo.submodule')");
  const importBinding = source.indexOf("import { registerOfficialDocsRoutes } from './official-docs.js';");
  const docsRegistration = source.indexOf('registerOfficialDocsRoutes(Router);');
  const fallback = source.indexOf("Router.get('*'");
  assert.ok(importBinding >= 0 && rawMongo >= 0 && docsRegistration > rawMongo && fallback > docsRegistration);
  assert.equal((source.match(/Router\.get\('\/docs\/1\.x'/g) || []).length, 0);
});
