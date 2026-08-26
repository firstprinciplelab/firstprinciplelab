'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { serialize, deserialize, calculateObjectSize } from '#bson';

export async function main() {
    const source = { name: 'RawMongo', nested: { active: true }, values: [1, 2, 3], createdAt: new Date('2026-08-05T00:00:00.000Z') };
const bytes = serialize(source);
const decoded = deserialize(bytes);
assert.equal(Buffer.isBuffer(bytes), true);
assert.deepEqual(decoded, source);
print('bson-serialize-deserialize', { bytes: bytes.byteLength, decoded });
  }

  if (isMain(import.meta.url)) await main();
