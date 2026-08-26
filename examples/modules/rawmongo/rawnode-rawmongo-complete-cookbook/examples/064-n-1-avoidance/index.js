'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RelationBatchRegistry } from '#rawmongo/orm';

export async function main() {
    const diagnostics = [];
const registry = new RelationBatchRegistry({ nPlusOneThreshold: 2, onNPlusOne: (value) => diagnostics.push(value) });
let loads = 0;
const loader = async (keys) => { loads++; return keys.map((owner_id) => ({ owner_id, title: `post-${owner_id}` })); };
const options = (keys) => ({ signature: 'posts-by-owner', shape: { relation: 'posts' }, keys, loader, keyOf: (row) => row.owner_id });
const [one, two] = await Promise.all([registry.load(options(['u1', 'u2'])), registry.load(options(['u2', 'u3']))]);
assert.equal(loads, 1);
assert.equal(one.length, 2);
assert.equal(two.length, 2);
print('n-plus-one-avoidance', { loads, snapshot: registry.snapshot(), diagnostics });
  }

  if (isMain(import.meta.url)) await main();
