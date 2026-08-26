'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { createOperationContext } from '#rawmongo/core';

export async function main() {
    const context = createOperationContext('cookbook', { find: 'users', filter: { active: true } }, { timeoutMS: 2500, correlationId: 'cookbook-operation' }, { profile: 'enterprise' });
assert.equal(context.dbName, 'cookbook');
assert.equal(context.commandName, 'find');
assert.equal(context.correlationId, 'cookbook-operation');
print('operation-context', {
  operationId: context.operationId,
  correlationId: context.correlationId,
  dbName: context.dbName,
  commandName: context.commandName,
  phase: context.execution?.phase || null,
  deadline: context.deadline?.toJSON?.() || null,
});
  }

  if (isMain(import.meta.url)) await main();
