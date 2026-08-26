'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

async function source(relative) {
  return await readFile(path.join(root, relative), 'utf8');
}

test('route provider binds aliases in alias -> original order', async () => {
  const text = await source(
    'src/routes/providers/ProtocolRouteServiceProvider.js',
  );

  assert.match(text, /app\.alias\(alias, target\)/u);
  assert.match(text, /app\.container\.alias\(alias, target\)/u);
  assert.doesNotMatch(text, /app\.alias\(target, alias\)/u);
  assert.doesNotMatch(text, /container\.alias\(target, alias\)/u);
});

test('Foundation route wrapper inherits canonical lifecycle metadata', async () => {
  const text = await source(
    'src/foundation/providers/RouteServerServiceProvider.js',
  );

  for (const key of [
    'providerId',
    'version',
    'dependencies',
    'optionalDependsOn',
    'after',
    'before',
    'priority',
    'provides',
    'capabilities',
  ]) {
    assert.match(
      text,
      new RegExp(
        `static\\s+${key}\\s*=\\s*[\\s\\S]*?ProtocolRouteServiceProvider\\.${key}`,
        'u',
      ),
      `metadata ${key} must inherit from the canonical provider`,
    );
  }
});

test('HTTP reload is opt-in and default route-module policy is auto', async () => {
  const config = await source('config/routes.js');
  const manager = await source('src/routes/ProtocolRouteManager.js');

  assert.match(
    config,
    /ROUTES_DEFAULT_EXPORT_POLICY[\s\S]*?'auto'/u,
  );
  assert.match(
    config,
    /ROUTES_RELOAD_HTTP[\s\S]*?false/u,
  );
  assert.match(
    manager,
    /const loadHttp\s*=\s*!reload\s*\|\|\s*this\.options\.development\.reloadHttp\s*===\s*true/u,
  );
});
