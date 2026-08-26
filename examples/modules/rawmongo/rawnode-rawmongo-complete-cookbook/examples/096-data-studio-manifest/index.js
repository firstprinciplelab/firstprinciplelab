'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { DataManifestCompiler } from '#rawmongo/studio';

export async function main() {
  const compiler = new DataManifestCompiler();
  const manifest = compiler.compile([
    {
      kind: 'model',
      id: 'users',
      version: '1.0.0',
      collection: 'users',
      fields: {},
      indexes: [],
      relations: {},
      tenancy: {},
    },
  ], { generatedAt: '2026-08-05T00:00:00.000Z' });
  assert.equal(manifest.schemaVersion >= 1, true);
  assert.equal(typeof manifest.buildId, 'string');
  print('data-studio-manifest', manifest);
}

if (isMain(import.meta.url)) await main();
