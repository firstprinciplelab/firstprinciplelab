'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { MigrationLease } from '#rawmongo/migrations';

export async function main() {
    let owned = true;
const repository = {
  async findOneAndUpdate() { return { name: 'migrations', owner: 'worker-a', fence: 7, expires_at: new Date(Date.now() + 10000) }; },
  async deleteOne(filter) { owned = false; return { deletedCount: filter.owner === 'worker-a' ? 1 : 0 }; },
  async updateOne(filter) { return { matchedCount: owned && filter.fence === 7 ? 1 : 0, modifiedCount: 1 }; },
};
const migrator = { logger: null, lockRepo() { return repository; } };
const lease = new MigrationLease(migrator, { name: 'migrations', owner: 'worker-a', fence: 7 }, { lockTtlMS: 10000, lockHeartbeatMS: 1000 });
assert.equal(lease.assert(), true);
assert.equal(await lease.renew(), true);
await lease.release();
assert.equal(owned, false);
print('fenced-migration-lease', lease.snapshot());
  }

  if (isMain(import.meta.url)) await main();
