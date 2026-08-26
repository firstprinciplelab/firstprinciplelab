'use strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BSON = require('./bson.cjs');
export default BSON;
export const { BSONError, BSONOffsetError, BSONRegExp, BSONRuntimeError, BSONSymbol, BSONTypeError, Binary, Code, DBRef, Decimal128, Double, EJSON, Int32, Long, MaxKey, MinKey, ObjectId, Timestamp, UUID, bsonType, calculateObjectSize, deserialize, deserializeStream, onDemand, serialize, serializeWithBufferAndIndex, setInternalBufferSize } = BSON;
