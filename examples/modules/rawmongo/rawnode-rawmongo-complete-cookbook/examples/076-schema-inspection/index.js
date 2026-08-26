'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { SchemaManager } from '#rawmongo/migrations';

export async function main() {
    await withMemory(async (client) => {
  const manager = new SchemaManager(client, { dbName: 'cookbook' });
  await manager.ensureCollection('users');
  await manager.table('users', (blueprint) => blueprint.index({ email: 1 }, { name: 'users_email' }));
  const report = await manager.inspect('users');
  assert.equal(report.exists, true);
  print('schema-inspection', report);
});
  }

  if (isMain(import.meta.url)) await main();
