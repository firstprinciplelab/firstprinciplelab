'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { SchemaApplyGuard } from '#rawmongo/studio';

export async function main() {
  const guard = new SchemaApplyGuard({ requireReason: true, allowDestructive: false });
  const safePlan = { changes: [{ type: 'createIndex', safety: 'online' }], safe: true };
  const approved = guard.assert(safePlan, {
    reason: 'add tenant index',
    actor: 'migration-bot',
    apply: true,
  });
  assert.equal(approved, true);
  assert.throws(
    () => guard.assert(
      { changes: [{ type: 'dropCollection', safety: 'destructive' }], safe: false },
      { reason: 'unsafe', actor: 'operator', apply: true },
    ),
    (error) => error.code === 'DATA_MUTATION_DENIED',
  );
  print('safe-schema-synchronization', { approved, plan: safePlan });
}

if (isMain(import.meta.url)) await main();
