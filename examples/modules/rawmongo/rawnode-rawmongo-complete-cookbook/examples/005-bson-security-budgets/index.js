'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { BsonBudget } from '#bson/security';

export async function main() {
    const budget = new BsonBudget({ enabled: true, maxDepth: 2, maxDocumentBytes: 64, maxStringBytes: 8, maxBinaryBytes: 8, maxKeys: 2, maxArrayItems: 2, maxWorkUnits: 3 }, 'strict');
budget.depth(2, 'root.child');
budget.key('a');
budget.key('b');
budget.arrayItem('items.0');
budget.work(3, 'root');
assert.throws(() => budget.key('c'), (error) => error.code === 'BSON_MAX_KEYS_EXCEEDED');
assert.throws(() => budget.stringBytes(9, 'name'), (error) => error.code === 'BSON_MAX_STRING_BYTES_EXCEEDED');
print('bson-security-budgets', { keys: budget.keys, arrayItems: budget.arrayItems, workUnits: budget.workUnits });
  }

  if (isMain(import.meta.url)) await main();
