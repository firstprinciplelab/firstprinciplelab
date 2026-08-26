'use strict';

const original = require('./package/index.js');
const names = Object.freeze([
  'BSONValue', 'BSONError', 'BSONVersionError', 'BSONRuntimeError', 'BSONOffsetError',
  'Code', 'BSONSymbol', 'DBRef', 'Binary', 'ObjectId', 'UUID', 'Long', 'Timestamp',
  'Double', 'Int32', 'MinKey', 'MaxKey', 'BSONRegExp', 'Decimal128',
  'serialize', 'serializeWithBufferAndIndex', 'deserialize', 'calculateObjectSize',
  'setInternalBufferSize', 'deserializeStream', 'serializeInto', 'ByteUtils',
  'NumberUtils', 'BSONType', 'EJSON', 'onDemand',
]);

const legacy = Object.create(null);
for (const name of names) legacy[name] = original[name];
module.exports = Object.freeze(legacy);
