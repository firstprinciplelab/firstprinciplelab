'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { EJSON, ObjectId, Decimal128 } from '#bson';

export async function main() {
    const value = { _id: new ObjectId('64b64c76f1c2c6a42fd6f002'), amount: Decimal128.fromString('9.99'), at: new Date('2026-08-05T12:00:00.000Z') };
const canonical = EJSON.stringify(value, { relaxed: false });
const relaxed = EJSON.stringify(value, { relaxed: true });
const restored = EJSON.parse(canonical, { relaxed: false });
assert.equal(restored._id.toHexString(), value._id.toHexString());
assert.equal(restored.amount.toString(), '9.99');
print('ejson', { canonical, relaxed });
  }

  if (isMain(import.meta.url)) await main();
