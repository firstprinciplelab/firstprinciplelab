'use strict';

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const entry = process.env.RAWNODE_BSON_ENTRY || 'raw-bson';
const BSON = require(entry);

export default BSON;
export const {
  Binary,
  BSONRegExp,
  Code,
  DBRef,
  Decimal128,
  Double,
  Int32,
  Long,
  MaxKey,
  MinKey,
  ObjectId,
  Timestamp,
  UUID,
  calculateObjectSize,
  createRawMongoCodec,
  deserialize,
  serialize,
} = BSON;
