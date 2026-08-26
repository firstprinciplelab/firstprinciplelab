'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Migrator } from '#rawmongo/migrations';

export async function main() {
    assert.equal(typeof Migrator.prototype.run, "function");
assert.equal(typeof Migrator.prototype.status, "function");
assert.equal(typeof Migrator.prototype.rollback, "function");
assert.equal(typeof Migrator.prototype.refresh, "function");
print("running-migrations", { methods: ['run', 'status', 'rollback', 'refresh', 'reset', 'validateChecksums'], lock: 'MigrationLease' });
  }

  if (isMain(import.meta.url)) await main();
