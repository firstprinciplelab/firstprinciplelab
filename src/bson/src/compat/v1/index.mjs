import legacy from './index.cjs';
export default legacy;
export const {
  BSONValue, BSONError, BSONVersionError, BSONRuntimeError, BSONOffsetError,
  Code, BSONSymbol, DBRef, Binary, ObjectId, UUID, Long, Timestamp, Double, Int32,
  MinKey, MaxKey, BSONRegExp, Decimal128, serialize, serializeWithBufferAndIndex,
  deserialize, calculateObjectSize, setInternalBufferSize, deserializeStream,
  serializeInto, ByteUtils, NumberUtils, BSONType, EJSON, onDemand,
} = legacy;
