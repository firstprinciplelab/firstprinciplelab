'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { ObjectId, Decimal128, Long, Int32, Double, Timestamp, UUID, Binary, MinKey, MaxKey, serialize, deserialize } from '#bson';

export async function main() {
    const document = {
  _id: new ObjectId('64b64c76f1c2c6a42fd6f001'),
  total: Decimal128.fromString('1234.50'),
  counter: Long.fromString('9007199254740993'),
  sequence: new Int32(7),
  ratio: new Double(0.25),
  stamp: Timestamp.fromNumber(42),
  token: new UUID('00112233-4455-6677-8899-aabbccddeeff'),
  bytes: new Binary(Buffer.from('rawnode')),
  low: new MinKey(),
  high: new MaxKey(),
};
const decoded = deserialize(serialize(document), { promoteLongs: false });
assert.equal(decoded._id.toHexString(), document._id.toHexString());
assert.equal(decoded.total.toString(), '1234.50');
assert.equal(decoded.counter.toString(), '9007199254740993');
print('bson-primitives', Object.fromEntries(Object.entries(decoded).map(([key, value]) => [key, value?._bsontype || typeof value])));
  }

  if (isMain(import.meta.url)) await main();
