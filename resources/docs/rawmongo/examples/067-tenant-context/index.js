'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { TenantContext } from '#rawmongo/orm';

export async function main() {
    const values = [];
await TenantContext.run('tenant-a', async () => {
  values.push(TenantContext.get());
  await Promise.resolve();
  values.push(TenantContext.get());
}, { actorId: 'user-1' });
assert.deepEqual(values, ['tenant-a', 'tenant-a']);
assert.equal(TenantContext.get(), null);
print('tenant-context', values);
  }

  if (isMain(import.meta.url)) await main();
